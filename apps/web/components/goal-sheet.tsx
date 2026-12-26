'use client';

import {
  COPY,
  LEVEL_LABELS,
  TITLE_LIMITS,
  currentRule,
  deviceClock,
  formatDay,
  periodLabel,
  repeatLabel,
  titleProblem,
  toAppError,
  type BoardDetail,
  type GoalHistoryEntry,
  type HabitWeek,
} from '@blueprint/client';
import type { HabitDay } from '@blueprint/core';
import type { Cell, GoalNode, GoalRepeatRule } from '@blueprint/shared-types';
import { useEffect, useRef, useState } from 'react';
import type { PlanApis } from '../lib/boards';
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
} from './goal-views';
import { RightIcon } from './icons';
import { ProgressReadOnly, ProgressSlider } from './progress-slider';
import { Button, Sheet, TextField, useToast, type ToastAction } from './ui';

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
  /** Saves, reloads the board and says so; false when it failed. */
  save(action: () => Promise<unknown>, done?: string): Promise<boolean>;
  busy: boolean;
}

interface GoalSheetProps {
  target: SheetTarget | null;
  detail: BoardDetail;
  week: HabitWeek;
  habitDays: ReadonlyMap<string, HabitDay>;
  apis: PlanApis;
  /** Reloads the board after a saved change. */
  onSaved(): Promise<void>;
  /** Completes or takes back; the page shows the message with undo. */
  onToggle(item: Completable, done: boolean): void;
  onAdded?(place: { level: 'sub' | 'action'; position: number }): void;
  onClose(): void;
  /** A message for the page, when the sheet is already closed. */
  show(message: string, action?: ToastAction): void;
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

/** Saves progress one value at a time; only the newest waiting value counts. */
function useProgressSaver(
  goal: GoalNode,
  cell: Cell,
  { apis, onSaved, show }: Pick<GoalSheetProps, 'apis' | 'onSaved' | 'show'>,
  say: (message: string, action?: ToastAction) => void,
) {
  const [value, setValue] = useState(goal.progress_pct);
  const saved = useRef(goal.progress_pct);
  const wanted = useRef<{ value: number; undo: boolean } | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The board was read again (a status or repeat change, for example).
  useEffect(() => {
    if (running.current) return;
    saved.current = goal.progress_pct;
    setValue(goal.progress_pct);
  }, [goal.progress_pct]);

  async function commit(next: number, undo = false) {
    setValue(next);
    wanted.current = { value: next, undo };
    if (running.current) return;
    running.current = true;
    const tell = (message: string, action?: ToastAction) =>
      (mounted.current ? say : show)(message, action);
    try {
      let from = saved.current;
      let last = wanted.current;
      while (wanted.current) {
        last = wanted.current;
        wanted.current = null;
        if (last.value !== saved.current) {
          from = saved.current;
          await apis.boards.saveProgress(
            cell.id,
            last.value === 0 ? { progress_pct: 0, status: 'todo' } : { progress_pct: last.value },
            { undo: last.undo },
          );
          saved.current = last.value;
        }
        // A value chosen while the board is read again gets its own round.
        if (!wanted.current) await onSaved();
      }
      if (last.undo) tell(COPY.toast.undone);
      else if (last.value !== from) {
        tell(last.value === 100 ? COPY.toast.completed : COPY.toast.progress(last.value), {
          label: COPY.common.undo,
          run: () => void commit(from, true),
        });
      }
    } catch {
      wanted.current = null;
      setValue(saved.current);
      tell(COPY.toast.saveFailed);
    } finally {
      running.current = false;
    }
  }
  return { value, commit };
}

function EditGoal({
  goal,
  cell,
  start,
  ...props
}: GoalSheetProps & { goal: GoalNode; cell: Cell; start: 'main' | 'more' }) {
  const { detail, week, habitDays, apis, onSaved, onToggle, onClose } = props;
  const { toast, show: say } = useToast();
  const [view, setView] = useState<View>(start);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const progress = useProgressSaver(goal, cell, props, say);

  const clock = deviceClock();
  const thisYear = Number(clock.today.slice(0, 4));
  const derived = detail.goals.some((item) => item.parent_goal_id === goal.id);
  const rule = derived ? null : currentRule(week.rules, goal.id, clock.today);
  const parent = detail.goals.find((item) => item.id === goal.parent_goal_id);
  const place = goal.level === 'action' && parent ? parent.title : LEVEL_LABELS[goal.level];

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
    async save(action, done = COPY.toast.saved) {
      setBusy(true);
      try {
        await action();
        await onSaved();
        say(done);
        return true;
      } catch (cause) {
        const { code, message } = toAppError(cause);
        // Known problems say what to do; anything else is simply "try again".
        say(code === 'unknown' || code === 'offline' ? COPY.toast.saveFailed : message);
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
  const back = () => setView('more');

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
    const done = rule ? (day?.checked ?? false) : progress.value >= 100;
    const item: Completable = { kind: rule ? 'habit' : 'goal', goal_id: goal.id, cell_id: cell.id };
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
              value={progress.value}
              onCommit={(next) => void progress.commit(next)}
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
                {row('more', COPY.goal.more)}
              </ul>
              {derived ? null : rule && !day?.scheduled ? (
                <p className="muted center">{COPY.goal.habitNotToday}</p>
              ) : (
                <Button
                  variant={done ? 'secondary' : 'primary'}
                  onClick={() => {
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
          {row('period', COPY.goal.period, periodLabel(goal.period))}
          {derived || goal.level === 'core'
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
    context.save(() => apis.today.undoChange(entry.undo!), COPY.toast.undone);

  return (
    <Sheet
      open
      onClose={onClose}
      title={VIEW_TITLES[view]}
      onBack={view === 'due' ? () => setView('main') : back}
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
        <RepeatView context={context} onDone={back} />
      ) : view === 'color' ? (
        <ColorView context={context} onDone={back} />
      ) : view === 'history' ? (
        <HistoryView context={context} onUndo={undoEntry} />
      ) : (
        <DeleteView context={context} onCancel={back} onDeleted={onClose} />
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
          setBusy(true);
          apis.boards
            .addGoal(detail.board.id, target, title.trim())
            .then(onSaved)
            .then(() => {
              onClose();
              onAdded?.(target);
            })
            .catch(() => {
              setBusy(false);
              say(COPY.toast.saveFailed);
            });
        }}
      >
        <TextField
          label={LEVEL_LABELS[target.level]}
          placeholder={area ? COPY.goal.addAreaPlaceholder : COPY.goal.addPlaceholder}
          value={title}
          data-autofocus
          error={touched || tooLong ? problem : null}
          onChange={(event) => setTitle(event.target.value)}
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
