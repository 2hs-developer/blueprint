'use client';

import {
  COPY,
  EMPTY_FORM,
  PLAN_WORDS,
  START_COPY,
  changesOf,
  createStartApi,
  currentRule,
  formFromTitle,
  formOf,
  goalRuleText,
  goalSaves,
  goalSide,
  isDoing,
  repeatFrom,
  repeatOf,
  titleErrorOf,
  toAppError,
  type GoalShown,
  type ItemForm,
  type PlanArea,
  type PlanRead,
} from '@blueprint/client';
import { itemState, type HabitDay, type StartWord } from '@blueprint/core';
import type { CellFields, GoalNode, UpdateItemFields } from '@blueprint/shared-types';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlanApis } from '../../lib/boards';
import { isOnline, useOfflineStatus } from '../../lib/offline';
import {
  AddRow,
  ColorMark,
  ErrorText,
  MainButton,
  MultilineField,
  Row,
  Sheet,
  Text,
  TextButton,
  TickCircle,
} from '../start';
import { ItemFields } from './item-form';

/** What needs a connection can be read without one, not changed. */
function Online({ children }: { children: ReactNode }) {
  const offline = useOfflineStatus()?.online === false;
  return (
    <>
      {offline ? (
        <Text small tone="muted">
          {COPY.common.offline}
        </Text>
      ) : null}
      <fieldset disabled={offline}>{children}</fieldset>
    </>
  );
}

/** Whether the sheet is still there when an answer comes: closing twice would close another. */
function useStillOpen() {
  const still = useRef(true);
  useEffect(() => {
    still.current = true;
    return () => {
      still.current = false;
    };
  }, []);
  return still;
}

interface ItemSheetProps {
  plan: PlanRead;
  apis: PlanApis;
  /** When the plan starts, if that is still ahead. */
  when: StartWord;
  /** Read out: the screen shows it already. */
  say(message: string): void;
  onClose(): void;
}

/**
 * S-start-16 on a plan that has started. "완료", Escape and Back all save what
 * was changed. A save that failed keeps the sheet and what was typed; then
 * Escape or Back leaves without it.
 */
export function EditSheet({
  plan,
  goal,
  apis,
  when,
  say,
  onMore,
  onClose,
}: ItemSheetProps & { goal: GoalNode; onMore(): void }) {
  const { detail, habits, home } = plan;
  const cellId = detail.cells.find((cell) => cell.goal_node_id === goal.id)?.id ?? null;
  const [before] = useState<ItemForm>(() =>
    formOf({
      title: goal.title,
      repeat: currentRule(habits.rules, goal.id, home.starts_on ?? home.day),
      time_of_day: goal.time_of_day ?? 'any',
      due_date: goal.target_date,
    }),
  );
  const [form, setForm] = useState(before);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const saving = useRef(false);
  const still = useStillOpen();
  const doing = isDoing(plan, goal);

  async function write(next: ItemForm, stage: UpdateItemFields['stage']) {
    const start = createStartApi(apis.client);
    const fields: CellFields = {};
    const item: UpdateItemFields = stage ? { stage, from: home.day } : {};
    for (const change of changesOf(before, next)) {
      if (change.kind === 'title') fields.title = change.title;
      else if (change.kind === 'due') fields.target_date = change.due_date;
      else if (change.kind === 'time') item.time_of_day = change.time_of_day;
    }
    if (cellId && Object.keys(fields).length > 0) {
      await apis.boards.saveGoal(detail.board.id, cellId, fields);
    }
    for (const change of changesOf(before, next)) {
      if (change.kind !== 'repeat') continue;
      const from = repeatFrom(detail.board);
      if (change.rule) await apis.habits.setRepeat(goal.id, change.rule, from);
      else await apis.habits.clearRepeat(goal.id, from);
    }
    if (Object.keys(item).length > 0) await start.updateItem(goal.id, item);
  }

  /** `leaving`: Escape, the dimmed background or Back, which always get out. */
  async function finish({
    stage,
    leaving = false,
    then,
  }: { stage?: UpdateItemFields['stage']; leaving?: boolean; then?(): void } = {}) {
    if (saving.current) return leaving ? onClose() : undefined;
    if (leaving && failed) return onClose();
    const problem = titleErrorOf(form.title, before.title);
    if (problem && !leaving) return setError(problem);
    // Left with a name that cannot be: the one before stays.
    const next = problem ? { ...form, title: before.title } : form;
    const done = () => {
      onClose();
      then?.();
    };
    if (!stage && changesOf(before, next).length === 0) return done();
    if (!isOnline()) return setFailed(COPY.common.offline);
    saving.current = true;
    setFailed(null);
    const result = await goalSaves.add(goal.id, () => write(next, stage));
    saving.current = false;
    if (result.kind === 'failed') {
      if (still.current) setFailed(COPY.toast.saveFailed);
      else goalSaves.tell(COPY.toast.saveFailed);
      return;
    }
    if (still.current) done();
    if (stage === 'doing') say(START_COPY.edit.saidStarted(next.title.trim(), when));
    else if (stage === 'later') say(START_COPY.edit.saidStopped(next.title.trim()));
  }

  return (
    <Sheet
      open
      done
      onClose={() => void finish()}
      onDismiss={() => void finish({ leaving: true })}
      title={START_COPY.edit.title}
    >
      <Online>
        <ItemFields
          value={form}
          onChange={(next) => {
            setForm(next);
            setFailed(null);
            if (next.title !== form.title) setError(titleErrorOf(next.title, before.title));
          }}
          onEnter={() => void finish()}
          start={home.starts_on ?? home.day}
          end={detail.board.period_end ?? `${detail.board.year}-12-31`}
          fixedName={!cellId}
          fixedDue={!cellId}
          nameError={error}
        />
        {failed ? <ErrorText top={20}>{failed}</ErrorText> : null}
        {itemState(goal) === 'done' ? null : doing ? (
          <>
            <TextButton quiet start top={12} onClick={() => void finish({ stage: 'later' })}>
              {START_COPY.edit.stop}
            </TextButton>
            <Text small>{START_COPY.edit.stopHelp}</Text>
          </>
        ) : (
          <MainButton onClick={() => void finish({ stage: 'doing' })}>
            {START_COPY.edit.begin(when)}
          </MainButton>
        )}
      </Online>
      {cellId ? (
        <TextButton quiet start top={12} onClick={() => void finish({ then: onMore })}>
          {PLAN_WORDS.more}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

/** S-start-16, empty: how often is read from the words until the person says it. */
export function AddSheet({
  plan,
  area,
  apis,
  when,
  say,
  onSaved,
  onClose,
}: ItemSheetProps & { area: PlanArea; onSaved(): Promise<void> }) {
  const { board } = plan.detail;
  const { home } = plan;
  const [form, setForm] = useState(EMPTY_FORM);
  const [chosen, setChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Made already, when only what came after it failed. */
  const made = useRef<string | null>(null);
  const cellMade = useRef<string | null>(null);
  const still = useStillOpen();

  async function save(begin: boolean) {
    if (busy) return;
    const title = form.title.trim();
    if (!title) {
      if (begin) setError(START_COPY.edit.nameFirst);
      else onClose();
      return;
    }
    const problem = titleErrorOf(title, '');
    setError(problem);
    if (problem) return;
    if (!isOnline()) return setFailed(COPY.common.offline);
    setFailed(null);
    setBusy(true);
    try {
      if (!made.current) {
        const cell = await apis.boards.addGoal(
          board.id,
          { level: 'action', parentCellId: area.cellId!, position: area.freeSlot! },
          title,
        );
        made.current = cell.goal_node_id;
        cellMade.current = cell.id;
      }
      const repeat = repeatOf(form);
      if (cellMade.current && !repeat && form.due_date) {
        await apis.boards.saveGoal(board.id, cellMade.current, { target_date: form.due_date });
      }
      const id = made.current;
      if (id) {
        if (repeat) await apis.habits.setRepeat(id, repeat, repeatFrom(board));
        await createStartApi(apis.client).updateItem(id, {
          stage: begin ? 'doing' : 'later',
          from: home.day,
          time_of_day: form.time_of_day,
        });
      }
      await onSaved();
      if (begin) say(START_COPY.edit.saidStarted(title, when));
      if (still.current) onClose();
    } catch (cause) {
      if (!still.current) return goalSaves.tell(COPY.toast.saveFailed);
      const { code, message } = toAppError(cause);
      setFailed(code === 'unknown' || code === 'offline' ? COPY.toast.saveFailed : message);
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      done
      onClose={() => void save(false)}
      onDismiss={() => {
        if (busy || failed || titleErrorOf(form.title, '')) onClose();
        else void save(false);
      }}
      title={START_COPY.edit.titleAdd}
    >
      <fieldset disabled={busy}>
        <ItemFields
          adding
          value={form}
          onChange={(next) => {
            setFailed(null);
            if (next.title === form.title) {
              setChosen(true);
              return setForm(next);
            }
            setError(next.title.trim() ? titleErrorOf(next.title, '') : null);
            setForm(chosen ? next : formFromTitle(next, next.title));
          }}
          onEnter={() => void save(false)}
          start={home.starts_on ?? home.day}
          end={board.period_end ?? `${board.year}-12-31`}
          nameError={error}
        />
      </fieldset>
      {failed ? <ErrorText top={20}>{failed}</ErrorText> : null}
      <MainButton busy={busy} onClick={() => void save(true)}>
        {START_COPY.edit.begin(when)}
      </MainButton>
    </Sheet>
  );
}

/** S-start-15 on a plan that has started: everything in one area. */
export function AreaSheet({
  plan,
  area,
  ticks,
  onItem,
  onAdd,
  onEdit,
  toast,
  onClose,
}: {
  plan: PlanRead;
  area: PlanArea;
  /** A plan from before is ticked here as well; one with chosen items only on Today. */
  ticks?: {
    habits: ReadonlyMap<string, HabitDay>;
    pending: ReadonlyMap<string, GoalShown>;
    onToggle(goal: GoalNode, done: boolean): void;
  };
  onItem(goal: GoalNode): void;
  onAdd(): void;
  onEdit(): void;
  toast?: ReactNode;
  onClose(): void;
}) {
  const { chosen } = plan.home;
  const row = (goal: GoalNode) => (
    <Row
      key={goal.id}
      size="tight"
      before={<ColorMark color={goal.color} />}
      small={goalRuleText(plan, goal)}
      value={
        itemState(goal) === 'done'
          ? START_COPY.plan.finishedMark
          : !isDoing(plan, goal)
            ? null
            : chosen
              ? START_COPY.area.doing
              : goalSide(plan, goal).side
      }
      onClick={() => onItem(goal)}
    >
      {goal.title}
    </Row>
  );
  const tickRow = (goal: GoalNode, { habits, pending, onToggle }: NonNullable<typeof ticks>) => {
    const habit = habits.get(goal.id);
    const done = pending.get(goal.id)?.done ?? (habit ? habit.checked : itemState(goal) === 'done');
    return (
      <div key={goal.id} className="st-tick-row">
        {!habit || habit.scheduled || done ? (
          <TickCircle item={goal.title} done={done} onToggle={() => onToggle(goal, !done)} />
        ) : (
          // Not one of its days: there is nothing to tick.
          <span className="is-empty" />
        )}
        {row(goal)}
      </div>
    );
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={area.goal.title}
      before={<ColorMark color={area.goal.color} />}
    >
      {area.actions.map((goal) => (ticks ? tickRow(goal, ticks) : row(goal)))}
      {area.cellId && area.freeSlot !== null ? (
        <AddRow onClick={onAdd}>{START_COPY.area.add}</AddRow>
      ) : null}
      {area.cellId ? (
        <TextButton quiet onClick={onEdit}>
          {PLAN_WORDS.editArea}
        </TextButton>
      ) : null}
      {toast}
    </Sheet>
  );
}

/**
 * S-start-17: only the sentence changes. `onSave` gets it once it is not empty;
 * when it says that saving failed, the sheet stays with what was typed.
 */
export function WishSheet({
  wish,
  onSave,
  onClose,
}: {
  wish: string;
  onSave(wish: string): Promise<boolean> | void;
  onClose(): void;
}) {
  const [value, setValue] = useState(wish);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const still = useStillOpen();
  async function finish(leaving = false) {
    const next = value.trim();
    if (leaving && (!next || failed || saving.current)) return onClose();
    if (saving.current) return;
    if (!next) return setError(START_COPY.wish.empty);
    if (next === wish) return onClose();
    const saved = onSave(next);
    if (saved) {
      saving.current = true;
      const ok = await saved;
      saving.current = false;
      if (!still.current) return ok ? undefined : goalSaves.tell(COPY.toast.saveFailed);
      if (!ok) {
        setFailed(true);
        return setError(COPY.toast.saveFailed);
      }
    }
    onClose();
  }
  return (
    <Sheet
      open
      done
      onClose={() => void finish()}
      onDismiss={() => void finish(true)}
      title={START_COPY.wish.title}
    >
      <MultilineField
        name={START_COPY.wish.title}
        value={value}
        maxLength={200}
        onChange={(next) => {
          setValue(next);
          setFailed(false);
          if (next.trim()) setError(null);
        }}
        onEnter={() => void finish()}
        hint={START_COPY.wish.help}
        error={error}
      />
    </Sheet>
  );
}
