'use client';

import {
  COPY,
  LEVEL_LABELS,
  TITLE_LIMITS,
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
  type GoalHistoryEntry,
  type GoalShown,
  type HomeHabits,
} from '@blueprint/client';
import type { HabitDay } from '@blueprint/core';
import type { Cell, GoalNode, GoalRepeatRule } from '@blueprint/shared-types';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { PlanApis } from '../lib/boards';
import { memoDrafts } from '../lib/memo-drafts';
import { isOnline, useOfflineStatus, type GoalChanges } from '../lib/offline';
import type { Completable } from './completion';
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
  saveMemo,
} from './goal-views';
import { RightIcon } from './icons';
import { ProgressReadOnly, ProgressSlider } from './progress-slider';
import { Button, Sheet, TitleField, useToast, type ToastAction } from './ui';

/** What the sheet is open for: a goal, or an empty square of the board. */
export type SheetTarget =
  | { kind: 'goal'; goalId: string; start?: 'main' | 'more' }
  | { kind: 'add'; level: 'sub' | 'action'; parentCellId: string; position: number };

type View =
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
  changes: GoalChanges;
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
  week: HomeHabits;
  habitDays: ReadonlyMap<string, HabitDay>;
  apis: PlanApis;
  /** Saves that also work without a connection; null while there is no board. */
  changes: GoalChanges | null;
  /** Reloads the board after a saved change. */
  onSaved(): Promise<void>;
  /** Completes or takes back; the page shows the message with undo. */
  onToggle(item: Completable, done: boolean): void;
  onAdded?(place: { level: 'sub' | 'action'; position: number }): void;
  onClose(): void;
}

const VIEW_TITLES: Record<Exclude<View, 'main' | 'more'>, string> = {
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
function useMounted() {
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
): Notice | undefined {
  const offer = repeatOffer(goal);
  if (!offer) return undefined;
  const run = async () => {
    const { today } = deviceClock();
    const result = await goalSaves.add(goal.id, () =>
      apis.habits.setRepeat(goal.id, offer.rule, today),
    );
    if (result.kind === 'saved') tell(COPY.toast.saved);
    if (result.kind === 'failed') tell(COPY.toast.saveFailed);
  };
  return {
    message: offer.message,
    action: { label: COPY.repeat.accept, run: () => void run(), goalId: goal.id },
  };
}

/** Settings that need a connection: they can be read, not changed. */
export function OnlineOnly({ children }: { children: ReactNode }) {
  const offline = useOfflineStatus()?.online === false;
  return (
    <>
      {offline ? <p className="caption">{COPY.common.offline}</p> : null}
      <fieldset disabled={offline}>{children}</fieldset>
    </>
  );
}

function EditGoal({
  goal: read,
  cell,
  start,
  changes,
  ...props
}: GoalSheetProps & {
  goal: GoalNode;
  cell: Cell;
  start: 'main' | 'more';
  changes: GoalChanges;
}) {
  const { detail, week, habitDays, apis, onToggle, onClose } = props;
  const { toast, show: say } = useToast();
  const [view, setView] = useState<View>(start);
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
  // A sheet that was closed meanwhile speaks through the page.
  const tell = (message: string, action?: ToastAction) =>
    mounted.current ? say(message, action) : goalSaves.tell(message, action);

  /** `undoOf`: the value that is taken back. */
  async function setProgress(value: number, undoOf?: number) {
    const undo = undoOf !== undefined;
    if (toggled.current && !undo) return;
    const { result, from } = await saveGoalProgress(
      goalSaves,
      read.id,
      { value, loaded: read.progress_pct, undo },
      () =>
        changes.setProgress(
          undo ? { ...read, progress_pct: undoOf } : read,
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
        run: () => void setProgress(from, value),
        goalId: read.id,
      });
    }
  }

  const clock = deviceClock();
  const thisYear = Number(clock.today.slice(0, 4));
  const derived = detail.goals.some((item) => item.parent_goal_id === goal.id);
  const rule = derived ? null : currentRule(week.rules, goal.id, clock.today);
  const action = goal.level === 'action';
  const parent = detail.goals.find((item) => item.id === goal.parent_goal_id);
  const place = goal.level === 'action' && parent ? parent.title : LEVEL_LABELS[goal.level];

  const context: GoalContext = {
    goal,
    cell,
    detail,
    apis,
    changes,
    derived,
    rule,
    repeating: new Set(week.rules.map((item) => item.goal_node_id)),
    today: clock.today,
    thisYear,
    busy,
    titleNotice: (title) =>
      repeatNoticeOf(apis, { ...goal, title, before: read.title, repeats: rule !== null }, tell),
    async save(action, done = COPY.toast.saved, shows) {
      setBusy(true);
      const result = await goalSaves.add(goal.id, action, shows ? { shows, replaces: true } : {});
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

  /** Closes the sheet or goes back, after saving a memo that was typed. */
  const leaves = useRef(0);
  async function leaveMemo(leave: () => void) {
    const mine = (leaves.current += 1);
    const memo = memoDrafts.leave(goal.id);
    if (memo !== null && !(await saveMemo(context, memo))) return;
    // Pressed again meanwhile: that press has left already.
    if (mounted.current && mine === leaves.current) leave();
  }
  // The page can also take the sheet away, as the browser's back button does.
  const saveTyped = useRef(() => undefined as void);
  useEffect(() => {
    saveTyped.current = () => void leaveMemo(() => undefined);
  });
  useEffect(() => () => saveTyped.current(), []);

  const row = (target: View, label: string, value?: string) => (
    <li>
      <button type="button" className="sheet-row" onClick={() => setView(target)}>
        <span>{label}</span>
        <span className="value">
          {value ? <span>{value}</span> : null}
          <RightIcon small />
        </span>
      </button>
    </li>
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
        <div className="sheet-content">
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
              <ul>
                {row(
                  'due',
                  COPY.goal.due,
                  goal.target_date ? formatDay(goal.target_date, thisYear) : undefined,
                )}
                {action ? row('repeat', COPY.goal.repeat, repeatLabel(rule)) : null}
                {row('more', COPY.goal.more)}
              </ul>
              {derived ? null : rule && !day?.scheduled ? (
                <p className="muted center">{COPY.goal.habitNotToday}</p>
              ) : (
                <Button
                  variant={done ? 'secondary' : 'primary'}
                  onClick={() => {
                    toggled.current = true;
                    onToggle(item, !done);
                    onClose();
                  }}
                >
                  {rule
                    ? done
                      ? COPY.goal.habitUndo
                      : COPY.goal.habitDone
                    : done
                      ? COPY.goal.uncomplete
                      : COPY.goal.complete}
                </Button>
              )}
            </>
          )}
        </div>
        {toast}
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
        <ul className="sheet-content is-tight">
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
            <li>
              <button
                type="button"
                className="sheet-row is-danger"
                onClick={() => setView('delete')}
              >
                {COPY.goal.remove}
              </button>
            </li>
          )}
        </ul>
        {toast}
      </Sheet>
    );
  }

  const undoEntry = (entry: GoalHistoryEntry) =>
    context.save(() => changes.undoChange(entry.undo!), COPY.toast.undone);

  const goBack = view === 'due' || (view === 'repeat' && action) ? () => setView('main') : back;

  return (
    <Sheet
      open
      onClose={view === 'memo' ? () => void leaveMemo(onClose) : onClose}
      title={VIEW_TITLES[view]}
      onBack={view === 'memo' ? () => void leaveMemo(back) : goBack}
    >
      {view === 'status' ? (
        <StatusView context={context} onDone={back} />
      ) : view === 'history' ? (
        <HistoryView context={context} onUndo={undoEntry} />
      ) : (
        <OnlineOnly>
          {view === 'due' ? (
            <DueView context={context} onDone={() => setView('main')} />
          ) : view === 'title' ? (
            <TitleView context={context} onDone={back} />
          ) : view === 'memo' ? (
            <MemoView context={context} onDone={back} />
          ) : view === 'period' ? (
            <PeriodView context={context} onDone={back} />
          ) : view === 'repeat' ? (
            <RepeatView context={context} onDone={action ? () => setView('main') : back} />
          ) : view === 'color' ? (
            <ColorView context={context} onDone={back} />
          ) : (
            <DeleteView
              context={context}
              onCancel={back}
              onDeleted={() => mounted.current && onClose()}
            />
          )}
        </OnlineOnly>
      )}
      {toast}
    </Sheet>
  );
}

function AddGoal({
  target,
  detail,
  apis,
  onSaved,
  onAdded,
  onClose,
}: GoalSheetProps & { target: Extract<SheetTarget, { kind: 'add' }> }) {
  const { toast, show: say } = useToast();
  const mounted = useMounted();
  const [title, setTitle] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const area = target.level === 'sub';
  const problem = titleProblem(target.level, title);
  const tooLong = title.trim().length > TITLE_LIMITS[target.level];
  return (
    <Sheet open onClose={onClose} title={area ? COPY.board.addArea : COPY.board.addGoal}>
      <form
        className="sheet-content"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTouched(true);
          if (problem || busy) return;
          // What was typed stays.
          if (!isOnline()) return say(COPY.common.offline);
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
        }}
      >
        <TitleField
          label={LEVEL_LABELS[target.level]}
          placeholder={area ? COPY.goal.addAreaPlaceholder : COPY.goal.addPlaceholder}
          value={title}
          data-autofocus
          error={touched || tooLong ? problem : null}
          onChange={setTitle}
        />
        <Button type="submit" busy={busy}>
          {COPY.common.save}
        </Button>
      </form>
      {toast}
    </Sheet>
  );
}

/** S-04: one goal at a time, on a sheet over the home or the board. */
export function GoalSheet(props: GoalSheetProps) {
  const { target, detail, changes } = props;
  if (!target) return null;
  if (target.kind === 'add') {
    return <AddGoal key={`${target.parentCellId}-${target.position}`} {...props} target={target} />;
  }
  const goal = detail.goals.find((item) => item.id === target.goalId);
  const cell = detail.cells.find((item) => item.goal_node_id === target.goalId);
  if (!goal || !cell || !changes) return null;
  return (
    <EditGoal
      key={goal.id}
      {...props}
      changes={changes}
      goal={goal}
      cell={cell}
      start={target.start ?? 'main'}
    />
  );
}
