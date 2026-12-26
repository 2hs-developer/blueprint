import {
  COPY,
  START_COPY,
  currentRule,
  itemRuleText,
  spacing,
  spacingFine,
  type BoardDetail,
  type OpenedHome,
  type StartApi,
} from '@blueprint/client';
import { itemState, type StartWord } from '@blueprint/core';
import { PLAN_TEXT_MAX_LENGTH, type GoalNode } from '@blueprint/shared-types';
import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import type { PlanApis } from '../boards';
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
import { repeatFrom } from './days';
import { ItemFields } from './item-fields';
import {
  EMPTY_FORM,
  changesOf,
  formFromTitle,
  formOf,
  repeatOf,
  titleErrorOf,
  type ItemForm,
} from './item-form';
import type { PlanArea } from './plan-tab';

const { area: AREA, edit: EDIT, wish: WISH } = START_COPY;
export const announce = (text: string) => AccessibilityInfo.announceForAccessibility(text);

/** What a sheet over the tabs is about. */
export type PlanSheet =
  | { kind: 'area'; goalId: string }
  | { kind: 'item'; goalId: string; from?: string }
  | { kind: 'new'; areaId: string }
  | { kind: 'wish' };

/** The rule an item has, or will start with, as its form takes it. */
export function formOfGoal(goal: GoalNode, { model, week }: OpenedHome): ItemForm {
  return formOf({
    title: goal.title,
    repeat: currentRule(week.rules, goal.id, model.starts_on ?? model.day),
    time_of_day: goal.time_of_day ?? 'any',
    due_date: goal.target_date,
  });
}

/** S-start-15 after the start. */
export function AreaContent({
  area,
  home,
  onItem,
  onAdd,
  onMenu,
}: {
  area: PlanArea;
  home: OpenedHome;
  onItem(goalId: string): void;
  onAdd?: () => void;
  /** The area's own name, memo, colour and removal; null without a place on the board. */
  onMenu?: () => void;
}) {
  return (
    <>
      {area.items.map((item, index) => {
        const done = item.status === 'done' || item.progress_pct >= 100;
        const doing = home.model.chosen && !done && itemState(item) !== 'later';
        const form = formOfGoal(item, home);
        const rule = itemRuleText({ ...form, repeat: repeatOf(form) });
        return (
          <Row
            key={item.id}
            inSheet
            first={index === 0}
            size="tight"
            small={home.model.chosen || form.often !== 'once' || form.due_date ? rule : null}
            value={
              doing
                ? AREA.doing
                : done
                  ? START_COPY.plan.finishedMark
                  : home.model.chosen
                    ? null
                    : START_COPY.common.percent(item.progress_pct)
            }
            onPress={() => onItem(item.id)}
          >
            {item.title}
          </Row>
        );
      })}
      {onAdd ? (
        <AddRow inSheet onPress={onAdd}>
          {AREA.add}
        </AddRow>
      ) : null}
      {onMenu ? (
        <TextButton quiet start onPress={onMenu}>
          {COPY.board.areaMenu}
        </TextButton>
      ) : null}
    </>
  );
}

/**
 * Runs saves of one goal in line with its other saves. What went wrong, or
 * null: a sheet says it itself, as it lies over the messages of the screen.
 */
export type Save = (goalId: string, run: () => Promise<unknown>) => Promise<string | null>;

/**
 * S-start-16 for a plan that has started, or was made and waits for its day.
 * It is a window of its own: "완료" saves what changed and closes.
 */
export function ItemSheet({
  goal,
  area,
  home,
  detail,
  before,
  apis,
  start,
  save,
  onMore,
  onClose,
}: {
  /** Null: a new item for `area`. */
  goal: GoalNode | null;
  area: PlanArea | null;
  home: OpenedHome;
  detail: BoardDetail;
  before: StartWord | null;
  apis: PlanApis;
  start: Pick<StartApi, 'updateItem'>;
  save: Save;
  /** Memo, history, colour and removal. */
  onMore(goalId: string): void;
  onClose(): void;
}) {
  const { board } = detail;
  const [read] = useState<ItemForm>(() => (goal ? formOfGoal(goal, home) : EMPTY_FORM));
  const [form, setForm] = useState(read);
  /** How often was answered by hand: the name does not change it any more. */
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noWeekday, setNoWeekday] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cell = goal ? detail.cells.find((item) => item.goal_node_id === goal.id) : undefined;
  const from = repeatFrom(board);
  const word = before ?? 'today';
  const state = goal ? itemState(goal) : 'later';
  const doing = goal !== null && (state === 'doing' || state === null);

  async function apply(goalId: string, cellId: string | null) {
    for (const change of changesOf(goal ? read : { ...EMPTY_FORM, title: form.title }, form)) {
      if (change.kind === 'title' && cellId) {
        await apis.boards.saveGoal(board.id, cellId, { title: change.title });
      } else if (change.kind === 'due' && cellId) {
        await apis.boards.saveGoal(board.id, cellId, { target_date: change.due_date });
      } else if (change.kind === 'repeat') {
        await (change.rule
          ? apis.habits.setRepeat(goalId, change.rule, from)
          : apis.habits.clearRepeat(goalId));
      } else if (change.kind === 'time') {
        await start.updateItem(goalId, { time_of_day: change.time_of_day });
      }
    }
  }

  /** `stage` left out: what is done or not done stays as it is. */
  async function finish(stage?: 'doing' | 'later') {
    if (busy) return;
    const empty = form.title.trim() === '';
    if (!goal && empty) {
      if (stage) setError(EDIT.nameFirst);
      else onClose();
      return;
    }
    const problem = titleErrorOf(form.title, read.title);
    if (problem) return setError(problem);
    if (goal && !stage && changesOf(read, form).length === 0) return onClose();
    setBusy(true);
    const title = form.title.trim();
    setFailure(null);
    const wrong = goal
      ? await save(goal.id, async () => {
          await apply(goal.id, cell?.id ?? null);
          if (stage) await start.updateItem(goal.id, { stage, from });
        })
      : await addNew(title, stage ?? 'later');
    setBusy(false);
    if (wrong) return setFailure(wrong);
    if (stage === 'doing') announce(EDIT.saidStarted(title, word));
    if (stage === 'later') announce(EDIT.saidStopped(title));
    onClose();
  }

  /** What was made already when a later step failed is not made twice. */
  const [made, setMade] = useState<{ id: string; cellId: string } | null>(null);
  async function addNew(title: string, stage: 'doing' | 'later') {
    if (!area?.add) return COPY.toast.saveFailed;
    const { level, parentCellId, position } = area.add;
    return save(made?.id ?? area.goal.id, async () => {
      let place = made;
      if (!place) {
        const cellMade = await apis.boards.addGoal(
          board.id,
          { level, parentCellId, position },
          title,
        );
        place = { id: cellMade.goal_node_id, cellId: cellMade.id };
        setMade(place);
      }
      await apply(place.id, place.cellId);
      await start.updateItem(place.id, { stage, from });
    });
  }

  return (
    <Sheet open done title={goal ? EDIT.title : EDIT.titleAdd} onClose={() => void finish()}>
      <ItemFields
        form={form}
        before={read.title}
        startDay={from}
        endDay={board.period_end ?? `${board.year}-12-31`}
        name={goal && !cell ? 'text' : 'field'}
        fresh={!goal}
        error={error}
        noWeekday={noWeekday}
        canDate={!goal || cell !== undefined}
        onChange={(next) => {
          setTouched(true);
          setNoWeekday(next === null);
          if (next) setForm(next);
        }}
        onTitle={(title) => {
          setError(null);
          setForm(goal || touched ? { ...form, title } : formFromTitle(form, title));
        }}
        onDone={() => void finish()}
      />
      {failure ? <ErrorText top={spacing.md}>{failure}</ErrorText> : null}
      {state === 'done' ? null : doing ? (
        <View style={{ marginTop: spacing.md }}>
          <TextButton quiet start disabled={busy} onPress={() => void finish('later')}>
            {EDIT.stop}
          </TextButton>
          <Text small>{EDIT.stopHelp}</Text>
        </View>
      ) : (
        <MainButton top={spacing.lg} busy={busy} onPress={() => void finish('doing')}>
          {EDIT.begin(word)}
        </MainButton>
      )}
      {goal && cell ? (
        <TextButton quiet start top={spacingFine.snug} onPress={() => onMore(goal.id)}>
          {COPY.goal.more}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

/** S-start-17: also before the start, where saving never fails. */
export function WishSheet({
  wish,
  limit = PLAN_TEXT_MAX_LENGTH,
  onSave,
  onClose,
}: {
  wish: string;
  limit?: number;
  /** Null when it was saved, or what went wrong. */
  onSave(wish: string): Promise<string | null>;
  onClose(): void;
}) {
  const [text, setText] = useState(wish);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function finish() {
    const next = text.trim();
    if (busy) return;
    if (next === '') return setError(WISH.empty);
    if (next === wish.trim()) return onClose();
    setBusy(true);
    const wrong = await onSave(next);
    setBusy(false);
    if (wrong) setError(wrong);
    else onClose();
  }
  return (
    <Sheet open done title={WISH.title} onClose={() => void finish()}>
      <MultilineField
        name={WISH.title}
        value={text}
        maxLength={limit}
        error={error}
        hint={WISH.help}
        onChange={(next) => {
          setText(next);
          setError(null);
        }}
        onEnter={() => void finish()}
      />
    </Sheet>
  );
}
