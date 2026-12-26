import {
  COPY,
  EMPTY_FORM,
  PLAN_WORDS,
  START_COPY,
  changesOf,
  currentRule,
  formFromTitle,
  formOf,
  goalRuleText,
  isDoing,
  isFinished,
  repeatFrom,
  spacing,
  spacingFine,
  titleErrorOf,
  type ItemForm,
  type PlanArea,
  type PlanRead,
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
import { ItemFields } from './item-fields';
import {
  LEAVES_UNSAVED,
  isOver,
  losesProgress,
  onClosing,
  overText,
  withColor,
  type ClosedBy,
} from './words';

const { area: AREA, edit: EDIT, wish: WISH } = START_COPY;
export const announce = (text: string) => AccessibilityInfo.announceForAccessibility(text);

/** What a sheet over the tabs is about. */
export type PlanSheet =
  | { kind: 'area'; goalId: string }
  | { kind: 'item'; goalId: string; from?: string }
  | { kind: 'new'; areaId: string }
  | { kind: 'wish' };

/** The rule an item has, or will start with, as its form takes it. */
export function formOfGoal(goal: GoalNode, { home, habits }: PlanRead): ItemForm {
  return formOf({
    title: goal.title,
    repeat: currentRule(habits.rules, goal.id, home.starts_on ?? home.day),
    time_of_day: goal.time_of_day ?? 'any',
    due_date: goal.target_date,
  });
}

/** S-start-15 after the start. */
export function AreaContent({
  area,
  plan,
  onItem,
  onAdd,
  onMenu,
}: {
  area: PlanArea;
  plan: PlanRead;
  onItem(goalId: string): void;
  onAdd?: () => void;
  /** The area's own name, memo, colour and removal; null without a place on the board. */
  onMenu?: () => void;
}) {
  const { home } = plan;
  return (
    <>
      {area.actions.length === 0 ? <Text tone="muted">{PLAN_WORDS.empty}</Text> : null}
      {area.actions.map((item, index) => {
        const done = isFinished(item);
        const doing = home.chosen && !done && isDoing(plan, item);
        const { often, due_date } = formOfGoal(item, plan);
        const over = !done && isOver({ repeat: often !== 'once', due_date }, home.day);
        const rule = over ? overText(due_date!) : goalRuleText(plan, item);
        const small = home.chosen || often !== 'once' || due_date ? rule : null;
        const value = doing
          ? AREA.doing
          : done
            ? START_COPY.plan.finishedMark
            : home.chosen
              ? null
              : START_COPY.common.percent(item.progress_pct);
        return (
          <Row
            key={item.id}
            inSheet
            first={index === 0}
            size="tight"
            small={small}
            value={value}
            color={item.color}
            name={[withColor(item.title, item.color), small, value].filter(Boolean).join(', ')}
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
          {PLAN_WORDS.editArea}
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
  plan,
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
  plan: PlanRead;
  before: StartWord | null;
  apis: PlanApis;
  start: Pick<StartApi, 'updateItem'>;
  save: Save;
  /** Memo, history, colour and removal. */
  onMore(goalId: string): void;
  onClose(): void;
}) {
  const { detail } = plan;
  const { board } = detail;
  const [read] = useState<ItemForm>(() => (goal ? formOfGoal(goal, plan) : EMPTY_FORM));
  const [form, setForm] = useState(read);
  /** How often was answered by hand: the name does not change it any more. */
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noWeekday, setNoWeekday] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** It could not be saved as it is: then only "완료" tries again. */
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const cell = goal ? detail.cells.find((item) => item.goal_node_id === goal.id) : undefined;
  const from = repeatFrom(board);
  const word = before ?? 'today';
  const state = goal ? itemState(goal) : 'later';
  // Its percent becomes that of the checks: said before it is saved.
  const loses = goal ? losesProgress(goal.progress_pct, read.often, form.often) : null;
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
          : apis.habits.clearRepeat(goalId, from));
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
    if (problem) {
      setFailed(true);
      return setError(problem);
    }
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
    if (wrong) {
      setFailed(true);
      return setFailure(wrong);
    }
    if (stage === 'doing') announce(EDIT.saidStarted(title, word));
    if (stage === 'later') announce(EDIT.saidStopped(title));
    onClose();
  }

  const close = (by: ClosedBy) => {
    if (busy) return;
    if (onClosing(by, failed) === 'leave') onClose();
    else void finish();
  };
  const changed = () => {
    setFailed(false);
    setFailure(null);
  };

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
    <Sheet
      open
      done
      title={goal ? EDIT.title : EDIT.titleAdd}
      color={goal?.color}
      onDone={() => close('done')}
      onClose={() => close('away')}
    >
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
          changed();
          setTouched(true);
          setNoWeekday(next === null);
          if (next) setForm(next);
        }}
        onTitle={(title) => {
          setError(null);
          changed();
          setForm(goal || touched ? { ...form, title } : formFromTitle(form, title));
        }}
        onDone={() => void finish()}
      />
      {loses ? (
        <Text small top={spacing.md}>
          {loses}
        </Text>
      ) : null}
      {failure ? <ErrorText top={spacing.md}>{failure}</ErrorText> : null}
      {failed ? <Text small>{LEAVES_UNSAVED}</Text> : null}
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
          {PLAN_WORDS.more}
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
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function finish(by: ClosedBy) {
    const next = text.trim();
    if (busy) return;
    if (onClosing(by, failed) === 'leave') return onClose();
    if (next === '') {
      setFailed(true);
      return setError(WISH.empty);
    }
    if (next === wish.trim()) return onClose();
    setBusy(true);
    const wrong = await onSave(next);
    setBusy(false);
    if (!wrong) return onClose();
    setFailed(true);
    setError(wrong);
  }
  return (
    <Sheet
      open
      done
      title={WISH.title}
      onDone={() => void finish('done')}
      onClose={() => void finish('away')}
    >
      <MultilineField
        name={WISH.title}
        value={text}
        maxLength={limit}
        error={error}
        hint={WISH.help}
        onChange={(next) => {
          setText(next);
          setError(null);
          setFailed(false);
        }}
        onEnter={() => void finish('done')}
      />
      {failed ? <Text small>{LEAVES_UNSAVED}</Text> : null}
    </Sheet>
  );
}
