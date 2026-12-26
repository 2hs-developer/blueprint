import type { DraftFallbackReason, PlanFormat } from '@blueprint/shared-types';
import { toAppError } from '../account/errors.js';
import type { PlanDraft } from '../boards/draft.js';
import { planFromInput, type PlanToCreate } from '../boards/model.js';
import { COPY } from '../copy.js';
import { startTimer, stopTimer } from '../timers.js';

/** After this long the waiting screen offers to go on without the draft. */
export const DRAFT_SLOW_MS = 5_000;

/** The new-plan screen (S-02), one step at a time. */
export type NewPlanState =
  | { step: 'input' }
  | { step: 'waiting'; slow: boolean; creating: boolean }
  | { step: 'failed'; reason: DraftFallbackReason; creating: boolean; createError: string | null }
  | {
      step: 'preview';
      plan: PlanToCreate;
      /** The format the draft is shown in, and the one its board will open in. */
      format: PlanFormat;
      creating: boolean;
      createError: string | null;
    }
  /** `drafted`: go to the home (first day); otherwise to the empty board. */
  | { step: 'created'; boardId: string; drafted: boolean };

export interface NewPlanFlow {
  getState(): NewPlanState;
  subscribe(listener: () => void): () => void;
  /** Asks for a draft. Also "make it again" after a failure. */
  start(text: string, year: number): void;
  /** Back to the input from waiting, failed or preview. Drops the draft. */
  backToInput(): void;
  /** Shows the same draft in another format. Asks for no new draft. */
  chooseFormat(format: PlanFormat): void;
  /** Creates the previewed board, opening in the chosen format. */
  accept(): void;
  /** Creates a board without a draft, while waiting or after a failure. */
  startBlank(): void;
}

/**
 * Runs a new plan from text to board and guarantees that one flow creates at
 * most one board: a draft only ever becomes a preview, a draft that arrives
 * after the user went on without it is dropped, and a second press while a
 * board is being created (or after it was) does nothing.
 */
export function createNewPlanFlow(deps: {
  draft(text: string, year: number): Promise<PlanDraft>;
  /** `format` is given only for a previewed draft; without it, 9칸 표. */
  create(plan: PlanToCreate, format?: PlanFormat): Promise<string>;
}): NewPlanFlow {
  let state: NewPlanState = { step: 'input' };
  let input = { text: '', year: 0 };
  /** Identifies the draft request whose answer is still wanted. */
  let run = 0;
  let creating = false;
  let slowTimer: unknown;
  const listeners = new Set<() => void>();

  function set(next: NewPlanState) {
    state = next;
    for (const listener of [...listeners]) listener();
  }

  function dropDraft() {
    run += 1;
    stopTimer(slowTimer);
  }

  async function create(
    plan: PlanToCreate,
    drafted: boolean,
    onError: (message: string) => NewPlanState,
    format?: PlanFormat,
  ) {
    if (creating) return;
    creating = true;
    try {
      const boardId = await (format ? deps.create(plan, format) : deps.create(plan));
      // `creating` stays true: this flow is finished.
      set({ step: 'created', boardId, drafted });
    } catch (cause) {
      creating = false;
      const { code, message } = toAppError(cause);
      // A limit has its own answer; anything else can simply be tried again.
      set(onError(code === 'too_many_boards' ? message : COPY.newPlan.createFailed));
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    start(text, year) {
      if (creating || state.step === 'waiting') return;
      input = { text, year };
      dropDraft();
      const mine = run;
      set({ step: 'waiting', slow: false, creating: false });
      slowTimer = startTimer(() => {
        if (mine === run) set({ step: 'waiting', slow: true, creating: false });
      }, DRAFT_SLOW_MS);
      void deps
        .draft(text, year)
        .catch((): PlanDraft => ({ ok: false, reason: 'provider_error' }))
        .then((result) => {
          if (mine !== run) return;
          stopTimer(slowTimer);
          set(
            result.ok
              ? {
                  step: 'preview',
                  plan: result.plan,
                  format: 'mandalart',
                  creating: false,
                  createError: null,
                }
              : { step: 'failed', reason: result.reason, creating: false, createError: null },
          );
        });
    },

    backToInput() {
      if (creating) return;
      dropDraft();
      set({ step: 'input' });
    },

    chooseFormat(format) {
      // The board being created opens in the format that was on screen.
      if (creating || state.step !== 'preview') return;
      set({ ...state, format, createError: null });
    },

    accept() {
      if (creating || state.step !== 'preview') return;
      const { plan, format } = state;
      set({ step: 'preview', plan, format, creating: true, createError: null });
      void create(
        plan,
        true,
        (createError) => ({ step: 'preview', plan, format, creating: false, createError }),
        format,
      );
    },

    startBlank() {
      if (creating || (state.step !== 'waiting' && state.step !== 'failed')) return;
      dropDraft();
      const reason = state.step === 'failed' ? state.reason : 'timeout';
      set(
        state.step === 'failed'
          ? { step: 'failed', reason, creating: true, createError: null }
          : { step: 'waiting', slow: true, creating: true },
      );
      void create(planFromInput(input.text, input.year), false, (createError) => ({
        step: 'failed',
        reason,
        creating: false,
        createError,
      }));
    },
  };
}
