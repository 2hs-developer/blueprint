import {
  COPY,
  LEVEL_LABELS,
  TITLE_LIMITS,
  clockOfPlan,
  currentRule,
  deviceClock,
  formatDay,
  goalSaves,
  periodLabel,
  repeatLabel,
  repeatOffer,
  saveGoalProgress,
  titleProblem,
  toAppError,
  withShown,
  type BoardDetail,
  type Completable,
  type GoalHistoryEntry,
  type GoalShown,
  type HabitWeek,
  type SavesPage,
  type ToastAction,
} from '@blueprint/client';
import type { HabitDay } from '@blueprint/core';
import type { Cell, GoalNode, GoalRepeatRule } from '@blueprint/shared-types';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { useColors } from './account';
import type { PlanApis } from './boards';
import {
  ColorView,
  DeleteView,
  DueView,
  HistoryView,
  MemoView,
  PeriodView,
  RepeatView,
  StatusView,
  TitleView,
} from './goal-views';
import { RightIcon } from './icons';
import { repeatFrom } from './plan/days';
import { ProgressReadOnly, ProgressSlider } from './progress-slider';
import { Sheet, SheetContent } from './screen';
import { AppButton, Row, T, TitleField, layout } from './ui';

/** What the sheet is open for: a goal, or an empty square of the board. */
export type SheetTarget =
  | { kind: 'goal'; goalId: string; start?: 'main' | 'more' }
  | { kind: 'add'; level: 'sub' | 'action'; parentCellId: string; position: number };

type SheetView =
  | 'main'
  | 'more'
  | 'due'
  | 'title'
  | 'memo'
  | 'status'
  | 'period'
  | 'repeat'
  | 'color'
  | 'history'
  | 'delete';

export interface Notice {
  message: string;
  action: ToastAction;
}

/** Everything the parts of the sheet need to show and change one goal. */
export interface GoalContext {
  goal: GoalNode;
  cell: Cell;
  detail: BoardDetail;
  apis: PlanApis;
  /** Goals below this one decide its progress. */
  derived: boolean;
  rule: GoalRepeatRule | null;
  /** Goal ids of the board that repeat. */
  repeating: ReadonlySet<string>;
  today: string;
  thisYear: number;
  /**
   * Saves after the changes of this goal made before it, reloads the board and
   * says so; false when it failed. `shows`: the progress it sets outright.
   */
  save(action: () => Promise<unknown>, done?: string | Notice, shows?: GoalShown): Promise<boolean>;
  /** What to say after `title` was saved: asks to repeat when it says how often. */
  titleNotice(title: string): Notice | undefined;
  busy: boolean;
}

interface GoalSheetProps {
  target: SheetTarget | null;
  detail: BoardDetail;
  week: HabitWeek;
  habitDays: ReadonlyMap<string, HabitDay>;
  apis: PlanApis;
  /** Shows a message of the screen; it stands above the open sheet. */
  say: SavesPage['show'];
  /** Reloads the board after a saved change. */
  onSaved(): Promise<void>;
  /** Completes or takes back; the page shows the message with undo. */
  onToggle(item: Completable, done: boolean): void;
  onAdded?(place: { level: 'sub' | 'action'; position: number }): void;
  onClose(): void;
}

const VIEW_TITLES: Record<Exclude<SheetView, 'main' | 'more'>, string> = {
  due: COPY.goal.dueLabel,
  title: COPY.goal.title,
  memo: COPY.goal.memo,
  status: COPY.goal.status,
  period: COPY.goal.period,
  repeat: COPY.repeat.question,
  color: COPY.goal.color,
  history: COPY.goal.history,
  delete: COPY.goal.removeTitle,
};

/** Whether the component is still on screen, for what ends after an await. */
export function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

/** The question after a title like "매일 걷기" was saved, with its one button. */
function repeatNoticeOf(
  apis: PlanApis,
  goal: Parameters<typeof repeatOffer>[0] & { id: string },
  tell: (message: string) => void,
  board: BoardDetail['board'],
): Notice | undefined {
  const offer = repeatOffer(goal);
  if (!offer) return undefined;
  const run = async () => {
    const from = repeatFrom(board);
    const result = await goalSaves.add(goal.id, () =>
      apis.habits.setRepeat(goal.id, offer.rule, from),
    );
    if (result.kind === 'saved') tell(COPY.toast.saved);
    if (result.kind === 'failed') tell(COPY.toast.saveFailed);
  };
  return {
    message: offer.message,
    action: { label: COPY.repeat.accept, run: () => void run(), goalId: goal.id },
  };
}

/** A line of a sheet that opens something, with its present value. */
export function SheetRow({
  label,
  value,
  danger,
  arrow = !danger,
  disabled,
  onPress,
}: {
  label: string;
  value?: string;
  danger?: boolean;
  arrow?: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  const c = useColors();
  return (
    <Row label={value ? `${label}, ${value}` : label} disabled={disabled} onPress={onPress}>
      <T tone={danger ? 'danger' : 'text'} style={value ? null : layout.grow}>
        {label}
      </T>
      {value ? (
        <T tone="muted" style={[layout.grow, { textAlign: 'right' }]}>
          {value}
        </T>
      ) : null}
      {arrow ? (
        <View style={{ marginLeft: -8 }}>
          <RightIcon small color={c.textMuted} />
        </View>
      ) : null}
    </Row>
  );
}

function EditGoal({
  goal: read,
  cell,
  start,
  ...props
}: GoalSheetProps & { goal: GoalNode; cell: Cell; start: 'main' | 'more' }) {
  const { detail, week, habitDays, apis, say, onToggle, onClose } = props;
  const [view, setView] = useState<SheetView>(start);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useMounted();
  /** Completing decides the progress: the slider has nothing left to save. */
  const toggled = useRef(false);
  const shown = useSyncExternalStore(
    goalSaves.subscribe,
    goalSaves.getShown,
    goalSaves.getShown,
  ).get(read.id);
  // The goal with the changes that are still being saved.
  const goal = withShown(read, shown);
  // A sheet that was closed meanwhile speaks through the screen in front.
  const tell: SavesPage['show'] = (message, action) =>
    mounted.current ? say(message, action) : goalSaves.tell(message, action);

  async function setProgress(value: number, undo = false) {
    if (toggled.current && !undo) return;
    const { result, from } = await saveGoalProgress(
      goalSaves,
      read.id,
      { value, loaded: read.progress_pct, undo },
      () =>
        apis.boards.saveProgress(
          cell.id,
          value === 0 ? { progress_pct: 0, status: 'todo' } : { progress_pct: value },
          { undo },
        ),
    );
    if (result.kind === 'failed') tell(COPY.toast.saveFailed);
    if (result.kind !== 'saved' || !result.last) return;
    if (undo) tell(COPY.toast.undone);
    else if (from !== null) {
      tell(value === 100 ? COPY.toast.completed : COPY.toast.progress(value), {
        label: COPY.common.undo,
        run: () => void setProgress(from, true),
      });
    }
  }

  const clock = clockOfPlan(deviceClock(), detail.board);
  const thisYear = Number(clock.today.slice(0, 4));
  const derived = detail.goals.some((item) => item.parent_goal_id === goal.id);
  const rule = derived ? null : currentRule(week.rules, goal.id, clock.today);
  const action = goal.level === 'action';
  const parent = detail.goals.find((item) => item.id === goal.parent_goal_id);
  const place = action && parent ? parent.title : LEVEL_LABELS[goal.level];

  const context: GoalContext = {
    goal,
    cell,
    detail,
    apis,
    derived,
    rule,
    repeating: new Set(week.rules.map((item) => item.goal_node_id)),
    today: clock.today,
    thisYear,
    busy,
    titleNotice: (title) =>
      repeatNoticeOf(
        apis,
        { ...goal, title, before: read.title, repeats: rule !== null },
        tell,
        detail.board,
      ),
    async save(run, done = COPY.toast.saved, shows) {
      setBusy(true);
      const result = await goalSaves.add(goal.id, run, shows ? { shows, replaces: true } : {});
      if (result.kind === 'saved') await result.reloaded;
      setBusy(false);
      if (result.kind === 'saved') {
        if (typeof done === 'string') tell(done);
        else tell(done.message, done.action);
        return true;
      }
      if (result.kind === 'failed') {
        const { code, message } = toAppError(result.error);
        // Known problems say what to do; anything else is simply "try again".
        tell(code === 'unknown' || code === 'offline' ? COPY.toast.saveFailed : message);
      }
      return false;
    },
  };
  const back = () => setView('more');

  const row = (target: SheetView, label: string, value?: string) => (
    <SheetRow label={label} value={value} onPress={() => setView(target)} />
  );

  if (view === 'main') {
    const day = habitDays.get(goal.id);
    const done = shown?.done ?? (rule ? (day?.checked ?? false) : goal.progress_pct >= 100);
    const item: Completable = {
      kind: rule ? 'habit' : 'goal',
      goal_id: goal.id,
      cell_id: cell.id,
      progress_pct: read.progress_pct,
    };
    return (
      <Sheet
        open
        onClose={onClose}
        title={goal.title}
        caption={goal.updated_by === 'ai_mcp' ? `${place} · AI가 고쳤어요` : place}
      >
        <SheetContent>
          {derived || rule ? (
            <ProgressReadOnly
              value={goal.progress_pct}
              help={derived ? COPY.goal.derived : COPY.goal.habit}
            />
          ) : (
            <ProgressSlider
              value={goal.progress_pct}
              onCommit={(next) => void setProgress(next)}
              onEntryChange={setTyping}
            />
          )}
          {typing ? null : (
            <>
              <View>
                {row(
                  'due',
                  COPY.goal.due,
                  goal.target_date ? formatDay(goal.target_date, thisYear) : undefined,
                )}
                {action ? row('repeat', COPY.goal.repeat, repeatLabel(rule)) : null}
                {row('more', COPY.goal.more)}
              </View>
              {derived ? null : rule && !day?.scheduled ? (
                <T tone="muted" center>
                  {COPY.goal.habitNotToday}
                </T>
              ) : (
                <AppButton
                  variant={done ? 'secondary' : 'primary'}
                  label={
                    rule
                      ? done
                        ? COPY.goal.habitUndo
                        : COPY.goal.habitDone
                      : done
                        ? COPY.goal.uncomplete
                        : COPY.goal.complete
                  }
                  onPress={() => {
                    toggled.current = true;
                    onToggle(item, !done);
                    onClose();
                  }}
                />
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    );
  }

  if (view === 'more') {
    return (
      <Sheet
        open
        onClose={onClose}
        title={goal.title}
        {...(start === 'main' ? { onBack: () => setView('main') } : { caption: place })}
      >
        <SheetContent tight>
          {row('title', COPY.goal.title)}
          {row('memo', COPY.goal.memo)}
          {derived || rule
            ? null
            : row(
                'status',
                COPY.goal.status,
                goal.status === 'done' ? '완료' : goal.status === 'todo' ? '할 일' : '진행 중',
              )}
          {/* An action repeats; a period next to that would say the same twice. */}
          {action ? null : row('period', COPY.goal.period, periodLabel(goal.period))}
          {derived || action || goal.level === 'core'
            ? null
            : row('repeat', COPY.goal.repeat, repeatLabel(rule))}
          {row('color', COPY.goal.color)}
          {derived ? null : row('history', COPY.goal.history)}
          {goal.level === 'core' ? null : (
            <SheetRow danger label={COPY.goal.remove} onPress={() => setView('delete')} />
          )}
        </SheetContent>
      </Sheet>
    );
  }

  const undoEntry = (entry: GoalHistoryEntry) =>
    context.save(() => apis.today.undoChange(entry.undo!), COPY.toast.undone);

  return (
    <Sheet
      open
      onClose={onClose}
      title={VIEW_TITLES[view]}
      onBack={view === 'due' || (view === 'repeat' && action) ? () => setView('main') : back}
    >
      {view === 'due' ? (
        <DueView context={context} onDone={() => setView('main')} />
      ) : view === 'title' ? (
        <TitleView context={context} onDone={back} />
      ) : view === 'memo' ? (
        <MemoView context={context} onDone={back} />
      ) : view === 'status' ? (
        <StatusView context={context} onDone={back} />
      ) : view === 'period' ? (
        <PeriodView context={context} onDone={back} />
      ) : view === 'repeat' ? (
        <RepeatView context={context} onDone={action ? () => setView('main') : back} />
      ) : view === 'color' ? (
        <ColorView context={context} onDone={back} />
      ) : view === 'history' ? (
        <HistoryView context={context} onUndo={undoEntry} />
      ) : (
        <DeleteView
          context={context}
          onCancel={back}
          onDeleted={() => mounted.current && onClose()}
        />
      )}
    </Sheet>
  );
}

function AddGoal({
  target,
  detail,
  apis,
  say,
  onSaved,
  onAdded,
  onClose,
}: GoalSheetProps & { target: Extract<SheetTarget, { kind: 'add' }> }) {
  const mounted = useMounted();
  const [title, setTitle] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const area = target.level === 'sub';
  const problem = titleProblem(target.level, title);
  const tooLong = title.trim().length > TITLE_LIMITS[target.level];
  function submit() {
    setTouched(true);
    if (problem || busy) return;
    setBusy(true);
    apis.boards
      .addGoal(detail.board.id, target, title.trim())
      .then(async (added) => {
        await onSaved();
        const notice =
          added.goal_node_id &&
          repeatNoticeOf(
            apis,
            {
              id: added.goal_node_id,
              level: target.level,
              title: title.trim(),
              repeats: false,
              progress_pct: 0,
            },
            goalSaves.tell,
            detail.board,
          );
        if (notice) goalSaves.tell(notice.message, notice.action);
        // Closed meanwhile: another sheet may be open by now.
        if (!mounted.current) return;
        onClose();
        onAdded?.(target);
      })
      .catch(() => {
        setBusy(false);
        if (mounted.current) say(COPY.toast.saveFailed);
        else goalSaves.tell(COPY.toast.saveFailed);
      });
  }
  return (
    <Sheet open onClose={onClose} title={area ? COPY.board.addArea : COPY.board.addGoal}>
      <SheetContent>
        <TitleField
          label={LEVEL_LABELS[target.level]}
          placeholder={area ? COPY.goal.addAreaPlaceholder : COPY.goal.addPlaceholder}
          value={title}
          error={touched || tooLong ? problem : null}
          onChange={setTitle}
          onSubmit={submit}
        />
        <AppButton label={COPY.common.save} busy={busy} onPress={submit} />
      </SheetContent>
    </Sheet>
  );
}

/** S-04: one goal at a time, on a sheet over the home or the board. */
export function GoalSheet(props: GoalSheetProps) {
  const { target, detail } = props;
  if (!target) return null;
  if (target.kind === 'add') {
    return <AddGoal key={`${target.parentCellId}-${target.position}`} {...props} target={target} />;
  }
  const goal = detail.goals.find((item) => item.id === target.goalId);
  const cell = detail.cells.find((item) => item.goal_node_id === target.goalId);
  if (!goal || !cell) return null;
  return (
    <EditGoal key={goal.id} {...props} goal={goal} cell={cell} start={target.start ?? 'main'} />
  );
}
