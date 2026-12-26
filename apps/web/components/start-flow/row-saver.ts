import { toAppError, type StartApi } from '@blueprint/client';
import type { PlanDraft, PlanStart } from '@blueprint/shared-types';

/** A change to the plan that has not started, made on whatever row is the newest. */
export interface RowEdit {
  draft?(draft: PlanDraft, row: PlanStart): PlanDraft;
  picks?(picks: readonly string[]): readonly string[];
}

const applyEdits = (row: PlanStart, edits: readonly RowEdit[]): PlanStart =>
  edits.reduce(
    (now, edit) => ({
      ...now,
      draft: now.draft && edit.draft ? edit.draft(now.draft, now) : now.draft,
      picks: edit.picks ? [...edit.picks(now.picks)] : now.picks,
    }),
    row,
  );

/** The words a plan was made from. Another line is another plan, with other items. */
const planIn = (row: PlanStart | null) => row?.draft?.line ?? null;

/**
 * Keeps the row of `plan_starts` and the changes the server does not have yet.
 * One save at a time. A save that failed stays and goes with the next one; when
 * another tab was quicker, the change is made again on what that tab saved.
 */
export function createRowSaver(
  api: Pick<StartApi, 'getPlanStart' | 'savePlanStart'>,
  onRow: (row: PlanStart | null) => void,
) {
  let saved: PlanStart | null = null;
  let edits: RowEdit[] = [];
  let line: Promise<void> = Promise.resolve();

  const shown = () => saved && applyEdits(saved, edits);
  function adopt(row: PlanStart | null) {
    if (planIn(row) !== planIn(saved)) edits = [];
    saved = row;
    onRow(shown());
  }

  async function send() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!saved || edits.length === 0) return;
      const sending = edits.length;
      const next = applyEdits(saved, edits);
      const now = edits;
      try {
        const row = await api.savePlanStart(saved, {
          ...(next.draft && now.some(({ draft }) => draft) ? { draft: next.draft } : {}),
          ...(now.some(({ picks }) => picks) ? { picks: next.picks } : {}),
        });
        edits = edits.slice(sending);
        saved = row;
        return onRow(shown());
      } catch (cause) {
        if (toAppError(cause).code !== 'plan_changed') return;
        const fresh = await api.getPlanStart().catch(() => null);
        if (!fresh) return;
        adopt(fresh);
      }
    }
  }
  const flush = () => (line = line.then(send, send));

  return {
    /** What was read, for example while a plan is made. */
    adopt,
    change(edit: RowEdit) {
      if (!saved) return;
      edits = [...edits, edit];
      onRow(shown());
      void flush();
    },
    /** Tries once more what could not be saved. */
    flush,
    /**
     * The row as it is on the server now, with what is still to be saved.
     * `gone`: the server has none any more, so it was started or thrown away.
     */
    async refresh(): Promise<{ row: PlanStart | null; gone: boolean }> {
      await flush();
      try {
        const fresh = await api.getPlanStart();
        if (!fresh) return { row: shown(), gone: true };
        adopt(fresh);
      } catch {
        // Not reached: what is on the screen is what there is.
      }
      return { row: shown(), gone: false };
    },
  };
}
