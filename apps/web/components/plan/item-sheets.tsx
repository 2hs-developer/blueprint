'use client';

import {
  COPY,
  START_COPY,
  createStartApi,
  currentRule,
  goalSaves,
  toAppError,
  type PlanRead,
} from '@blueprint/client';
import { itemState, readPlanLine, type StartWord } from '@blueprint/core';
import type { CellFields, GoalNode, UpdateItemFields } from '@blueprint/shared-types';
import { useRef, useState, type ReactNode } from 'react';
import type { PlanApis } from '../../lib/boards';
import { isOnline, useOfflineStatus } from '../../lib/offline';
import { isDoing, ruleInput } from '../../lib/plan-items';
import { goalRuleText, goalSide, type PlanArea } from '../../lib/plan-shape';
import {
  AddRow,
  ErrorText,
  MainButton,
  MultilineField,
  Row,
  Sheet,
  Text,
  TextButton,
} from '../start';
import { ItemForm, nameProblem, type ItemValue } from './item-form';
import { PLAN_WORDS } from './words';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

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

interface ItemSheetProps {
  plan: PlanRead;
  apis: PlanApis;
  /** When the plan starts, if that is still ahead. */
  when: StartWord;
  /** Read out: the screen shows it already. */
  say(message: string): void;
  onClose(): void;
}

/** S-start-16 on a plan that has started: "완료" saves what was changed. */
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
  const [before] = useState<ItemValue>(() => ({
    title: goal.title,
    repeat: ruleInput(currentRule(habits.rules, goal.id, home.day)),
    time_of_day: goal.time_of_day ?? 'any',
    due_date: goal.target_date,
    ask: false,
  }));
  const [value, setValue] = useState(before);
  const [error, setError] = useState<string | null>(null);
  const doing = isDoing(plan, goal);

  async function write(next: ItemValue, stage: UpdateItemFields['stage']) {
    const fields: CellFields = {};
    if (next.title !== before.title) fields.title = next.title;
    if (!next.repeat && next.due_date !== before.due_date) fields.target_date = next.due_date;
    if (cellId && Object.keys(fields).length > 0) {
      await apis.boards.saveGoal(detail.board.id, cellId, fields);
    }
    if (!same(next.repeat, before.repeat)) {
      if (next.repeat) await apis.habits.setRepeat(goal.id, next.repeat, home.day);
      else await apis.habits.clearRepeat(goal.id);
    }
    const time = next.time_of_day === before.time_of_day ? {} : { time_of_day: next.time_of_day };
    if (stage) {
      await createStartApi(apis.client).updateItem(goal.id, { stage, from: home.day, ...time });
    } else if (time.time_of_day) await createStartApi(apis.client).updateItem(goal.id, time);
  }

  /** False when the name has to be put right first. */
  function finish(stage?: UpdateItemFields['stage']): boolean {
    const next = { ...value, title: value.title.trim() };
    const problem = nameProblem(next.title, before.title);
    setError(problem);
    if (problem) return false;
    onClose();
    if (!stage && same(next, before)) return true;
    if (!isOnline()) {
      goalSaves.tell(COPY.common.offline);
      return true;
    }
    void goalSaves
      .add(goal.id, () => write(next, stage))
      .then((result) => {
        if (result.kind === 'failed') goalSaves.tell(COPY.toast.saveFailed);
        else if (stage === 'doing') say(START_COPY.edit.saidStarted(next.title, when));
        else if (stage === 'later') say(START_COPY.edit.saidStopped(next.title));
      });
    return true;
  }

  return (
    <Sheet open done onClose={() => finish()} title={START_COPY.edit.title}>
      <Online>
        <ItemForm
          value={value}
          onChange={(patch) => {
            setValue({ ...value, ...patch });
            if (patch.title !== undefined) setError(nameProblem(patch.title, before.title));
          }}
          onEnter={() => finish()}
          start={home.starts_on ?? home.day}
          end={detail.board.period_end ?? `${detail.board.year}-12-31`}
          fixedName={!cellId}
          fixedDue={!cellId}
          nameError={error}
        />
        {itemState(goal) === 'done' ? null : doing ? (
          <>
            <TextButton quiet start top={12} onClick={() => finish('later')}>
              {START_COPY.edit.stop}
            </TextButton>
            <Text small>{START_COPY.edit.stopHelp}</Text>
          </>
        ) : (
          <MainButton onClick={() => finish('doing')}>{START_COPY.edit.begin(when)}</MainButton>
        )}
      </Online>
      {cellId ? (
        <TextButton quiet start top={12} onClick={() => finish() && onMore()}>
          {PLAN_WORDS.more}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

const EMPTY: ItemValue = { title: '', repeat: null, time_of_day: 'any', due_date: null, ask: true };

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
  const [value, setValue] = useState(EMPTY);
  const [chosen, setChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Made already, when only what came after it failed. */
  const made = useRef<string | null>(null);

  async function save(begin: boolean) {
    if (busy) return;
    const title = value.title.trim();
    if (!title) {
      if (begin) setError(START_COPY.edit.nameFirst);
      else onClose();
      return;
    }
    const problem = nameProblem(title, '');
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
        if (!value.repeat && value.due_date) {
          await apis.boards.saveGoal(board.id, cell.id, { target_date: value.due_date });
        }
      }
      const id = made.current;
      if (id) {
        if (value.repeat) await apis.habits.setRepeat(id, value.repeat, home.day);
        await createStartApi(apis.client).updateItem(id, {
          stage: begin ? 'doing' : 'later',
          from: home.day,
          time_of_day: value.time_of_day,
        });
      }
      await onSaved();
      if (begin) say(START_COPY.edit.saidStarted(title, when));
      onClose();
    } catch (cause) {
      const { code, message } = toAppError(cause);
      setFailed(code === 'unknown' || code === 'offline' ? COPY.toast.saveFailed : message);
      setBusy(false);
    }
  }

  return (
    <Sheet open done onClose={() => void save(false)} title={START_COPY.edit.titleAdd}>
      <fieldset disabled={busy}>
        <ItemForm
          adding
          value={value}
          onChange={(patch) => {
            setFailed(null);
            if (patch.title === undefined) {
              setChosen(true);
              setValue({ ...value, ...patch });
              return;
            }
            setError(patch.title.trim() ? nameProblem(patch.title, '') : null);
            const read = patch.title.trim() ? readPlanLine(patch.title.trim()) : EMPTY;
            setValue({
              ...value,
              ...(chosen
                ? {}
                : { repeat: read.repeat, time_of_day: read.time_of_day, ask: read.ask }),
              title: patch.title,
            });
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
  onItem,
  onAdd,
  onEdit,
  onClose,
}: {
  plan: PlanRead;
  area: PlanArea;
  onItem(goal: GoalNode): void;
  onAdd(): void;
  onEdit(): void;
  onClose(): void;
}) {
  const { chosen } = plan.home;
  return (
    <Sheet open onClose={onClose} title={area.goal.title}>
      {area.actions.map((goal) => (
        <Row
          key={goal.id}
          size="tight"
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
      ))}
      {area.cellId && area.freeSlot !== null ? (
        <AddRow onClick={onAdd}>{START_COPY.area.add}</AddRow>
      ) : null}
      {area.cellId ? (
        <TextButton quiet onClick={onEdit}>
          {PLAN_WORDS.editArea}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

/** S-start-17: only the sentence changes. `onSave` gets it once it is not empty. */
export function WishSheet({
  wish,
  onSave,
  onClose,
}: {
  wish: string;
  onSave(wish: string): void;
  onClose(): void;
}) {
  const [value, setValue] = useState(wish);
  const [error, setError] = useState<string | null>(null);
  const finish = () => {
    const next = value.trim();
    if (!next) return setError(START_COPY.wish.empty);
    onClose();
    if (next !== wish) onSave(next);
  };
  return (
    <Sheet open done onClose={finish} title={START_COPY.wish.title}>
      <MultilineField
        name={START_COPY.wish.title}
        value={value}
        maxLength={200}
        onChange={(next) => {
          setValue(next);
          if (next.trim()) setError(null);
        }}
        onEnter={finish}
        hint={START_COPY.wish.help}
        error={error}
      />
    </Sheet>
  );
}
