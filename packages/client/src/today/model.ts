import {
  itemState,
  localDateOf,
  pickTodayGoals,
  rankHabits,
  ruleOn,
  summarizeActivity,
  summarizeHabits,
  type HabitDay,
  type TodayPick,
  type TodayReason,
  type TodayState,
} from '@blueprint/core';
import type {
  Board,
  GoalNode,
  GoalRepeatRule,
  ProgressLog,
  TimeOfDay,
} from '@blueprint/shared-types';
import type { BoardDetail } from '../boards/api.js';
import type { HabitWeek } from '../boards/habits.js';
import { clockOfPlan, dayOffsetOf, type DayClock } from './clock.js';

export { deviceClock, type TodayClock } from './clock.js';

/** A board's rule versions and the checks of the week that holds today. */
export type HomeHabits = Pick<HabitWeek, 'rules' | 'checks'>;

/** How many recent changes the home shows. */
export const RECENT_CHANGE_COUNT = 4;
/** One tap on "+10%". */
export const PROGRESS_STEP = 10;

export interface HomePick {
  goal_id: string;
  /** Null for an item below the board, which has no mandalart cell: write by goal id. */
  cell_id: string | null;
  /**
   * `habit`: a goal with a repeat rule. It is done for today by a check
   * (`completeGoal` checks today's date) and has no percentage to add to.
   */
  kind: 'habit' | 'goal';
  /** Whether "+10%" may be offered: an open goal, never a habit. */
  can_add_progress: boolean;
  /** N-per-week habits only: checks so far and the target for this week. */
  habit_week: { done: number; target: number } | null;
  /** `shortWeekNote` of the habit: set only in a first week that began late. */
  week_note: string | null;
  title: string;
  /** Title of the sub goal the action belongs to. */
  area_title: string | null;
  /** Current progress, 0-100. */
  progress_pct: number;
  reason: TodayReason;
  /** One short line saying why it is here, or that it was finished today. */
  reason_text: string;
  /** Completed today: show it checked, keep it in place. */
  done: boolean;
  days_left: number | null;
  days_untouched: number | null;
  // With these three, `orderTodayItems(picks, day)` puts the list in the order of the day.
  /** The repeat in force on `HomeModel.day`; null for something done once. */
  repeat: Pick<GoalRepeatRule, 'kind' | 'weekdays' | 'times_per_week'> | null;
  time_of_day: TimeOfDay;
  due_date: string | null;
}

export interface RecentChange {
  log_id: string;
  goal_id: string;
  cell_id: string | null;
  /** `habit`: a check of `habit_date`; undoing it unchecks that date. */
  kind: 'habit' | 'goal';
  habit_date: string | null;
  title: string;
  previous_pct: number;
  new_pct: number;
  logged_at: string;
  /** "완료했어요", "30% → 40%" or, for a habit check, "체크했어요". */
  text: string;
  /**
   * True only for the newest change of a goal whose progress is still what
   * that change set. Undoing an older one would overwrite later work. A
   * habit check can be undone while the goal is still a habit.
   */
  undoable: boolean;
}

export interface HomeModel {
  board: Board;
  /** The date the list is for. Check habits on this date, not on the clock's. */
  day: string;
  /** The plan's first day while it is still ahead ("내일부터예요"), else null. */
  starts_on: string | null;
  /**
   * The person chose what to do in this plan, so `picks` holds all of it and
   * `later_count` items wait. False: a plan from before, with a short list
   * chosen by the rule.
   */
  chosen: boolean;
  later_count: number;
  state: TodayState;
  /** Overall achievement: the core goal's calculated progress, 0-100. */
  progress_pct: number;
  picks: HomePick[];
  /** How many picks are done today. */
  done_count: number;
  /** Habits still to be done today that are not among `picks`. */
  due_habits_not_shown: number;
  recent: RecentChange[];
}

/** Why a goal is in today's list, in one short line. */
export function describeReason(
  pick: Pick<TodayPick<unknown>, 'reason' | 'days_left' | 'days_untouched' | 'start_pct'>,
  habit?: Pick<HabitDay, 'week_done' | 'week_target'>,
): string {
  switch (pick.reason) {
    case 'habit_due':
      return habit && habit.week_target !== null
        ? `이번 주 ${habit.week_target}번 중 ${habit.week_done ?? 0}번 했어요`
        : '오늘 하는 날이에요';
    case 'overdue':
      return `기한이 ${Math.abs(pick.days_left ?? 0)}일 지났어요`;
    case 'due_soon':
      if (pick.days_left === 0) return '오늘까지예요';
      if (pick.days_left === 1) return '내일까지예요';
      return `${pick.days_left ?? 0}일 남았어요`;
    case 'stale':
      return pick.days_untouched === null
        ? '한동안 그대로예요'
        : `${pick.days_untouched}일째 그대로예요`;
    case 'in_progress':
      return `${pick.start_pct}%까지 왔어요`;
    case 'not_started':
      return '아직 시작 전이에요';
    case 'first_step':
      return '여기서부터 시작해 봐요';
  }
}

/**
 * Why this week asks for fewer times than the title says: the repeat began in
 * the middle of the week. Null in every other case.
 */
export function shortWeekNote(
  day: Pick<HabitDay, 'week_shortened' | 'week_target'>,
): string | null {
  return day.week_shortened && day.week_target !== null
    ? `이번 주는 ${day.week_target}번만 하면 돼요`
    : null;
}

export const DONE_TODAY_TEXT = '오늘 끝냈어요';
export const HABIT_DONE_TODAY_TEXT = '오늘 했어요';
export const HABIT_CHECKED_TEXT = '체크했어요';

/** One recent change: "완료했어요", "30% → 40%" or "체크했어요" for a habit check. */
export function describeChange(
  change: Pick<ProgressLog, 'previous_pct' | 'new_pct'> & Partial<Pick<ProgressLog, 'habit_date'>>,
): string {
  if (change.new_pct >= 100 && change.previous_pct < 100) return '완료했어요';
  if (change.habit_date) return HABIT_CHECKED_TEXT;
  return change.new_pct >= 100 ? '완료했어요' : `${change.previous_pct}% → ${change.new_pct}%`;
}

/** A log that takes a change back: an undo, or the uncheck of a habit date. */
function isUndo(log: ProgressLog): boolean {
  return log.is_undo === true || log.habit_checked === false;
}

/** Whether `undo` is the reversal of `change` (both of the same goal). */
function reverses(undo: ProgressLog, change: ProgressLog): boolean {
  if (undo.habit_date !== null || change.habit_date !== null) {
    return undo.habit_date === change.habit_date;
  }
  return undo.new_pct === change.previous_pct && undo.previous_pct === change.new_pct;
}

/**
 * The latest progress changes of a board, newest first. Left out: note-only
 * logs, undo logs (and habit unchecks), and the change each of them took
 * back — what was undone did not happen as far as the list is concerned.
 * `logs` may be in any order. `habitGoalIds` are the goals that repeat now.
 */
export function recentChanges(
  detail: Pick<BoardDetail, 'goals' | 'cells'>,
  logs: readonly ProgressLog[],
  count: number = RECENT_CHANGE_COUNT,
  habitGoalIds: ReadonlySet<string> = new Set(),
): RecentChange[] {
  const goals = new Map<string, GoalNode>(detail.goals.map((goal) => [goal.id, goal]));
  const cells = new Map<string, string>(detail.cells.map((cell) => [cell.goal_node_id, cell.id]));
  const seen = new Set<string>();
  /** Per goal: undo logs whose change (an older log) has not been met yet. */
  const pendingUndos = new Map<string, ProgressLog[]>();
  const changes: RecentChange[] = [];
  const ordered = logs
    .filter((log) => log.previous_pct !== log.new_pct || log.habit_date !== null)
    .map((log, index) => ({ log, index }))
    .sort((a, b) => Date.parse(b.log.logged_at) - Date.parse(a.log.logged_at) || a.index - b.index);
  for (const { log } of ordered) {
    const goal = goals.get(log.goal_node_id);
    if (!goal) continue;
    const pending = pendingUndos.get(goal.id) ?? [];
    if (isUndo(log)) {
      pendingUndos.set(goal.id, [...pending, log]);
      continue;
    }
    const undoneBy = pending.findIndex((undo) => reverses(undo, log));
    if (undoneBy >= 0) {
      pendingUndos.set(
        goal.id,
        pending.filter((_, index) => index !== undoneBy),
      );
      continue;
    }
    const newest = !seen.has(goal.id);
    seen.add(goal.id);
    if (changes.length >= count) continue;
    const cell_id = cells.get(goal.id) ?? null;
    const habitCheck = log.habit_date !== null;
    const repeats = habitGoalIds.has(goal.id);
    changes.push({
      log_id: log.id,
      goal_id: goal.id,
      cell_id,
      kind: habitCheck ? 'habit' : 'goal',
      habit_date: log.habit_date,
      title: goal.title,
      previous_pct: log.previous_pct,
      new_pct: log.new_pct,
      logged_at: log.logged_at,
      text: describeChange(log),
      undoable: habitCheck
        ? newest && repeats
        : newest && !repeats && goal.progress_pct === log.new_pct,
    });
  }
  return changes;
}

/**
 * Everything the home shows for one board: today's picks with their reason,
 * the overall progress and the recent changes. Pure: same input, same model.
 * `logs` are today's logs plus each goal's latest change before today (see
 * `createTodayApi`); `habits` are the board's repeat rules and at least this
 * week's checks. `limit` is for plans whose items were not chosen.
 */
export function buildHomeModel(
  detail: BoardDetail,
  logs: readonly ProgressLog[],
  deviceTime: DayClock,
  limit?: number,
  habits: HomeHabits = { rules: [], checks: [] },
): HomeModel {
  const cells = new Map<string, string>(detail.cells.map((cell) => [cell.goal_node_id, cell.id]));
  const clock = clockOfPlan(deviceTime, detail.board);
  const offset = dayOffsetOf(clock);
  const day = clock.today;
  const start = detail.board.period_start;
  const chosen = detail.goals.some((goal) => goal.stage != null);
  const isLater = (goal: GoalNode) =>
    chosen && goal.level === 'action' && itemState(goal) === 'later';
  const habitDays = summarizeHabits(
    habits.rules,
    habits.checks,
    detail.board,
    day,
    localDateOf(detail.board.created_at, offset),
  );
  const ruleOf = (goalId: string) => {
    const rules = habits.rules.filter((rule) => rule.goal_node_id === goalId);
    // Before the first day: the rule it will start with.
    const rule = ruleOn(rules, start && day < start ? start : day);
    return (
      rule && {
        kind: rule.kind,
        weekdays: rule.weekdays,
        times_per_week: rule.times_per_week,
      }
    );
  };
  const today = pickTodayGoals({
    goals: detail.goals.filter((goal) => !isLater(goal)),
    all: chosen,
    activity: summarizeActivity(logs, day, offset),
    today: day,
    utcOffsetMinutes: offset,
    archived: detail.board.is_archived,
    habits: habitDays,
    habitRanks: rankHabits(habits.rules, habits.checks, detail.board, logs, day, offset),
    ...(limit === undefined ? {} : { limit }),
  });
  const core = detail.goals.find((goal) => goal.level === 'core' && goal.parent_goal_id === null);
  return {
    board: detail.board,
    day,
    starts_on: start && day < start ? start : null,
    chosen,
    later_count: detail.goals.filter(isLater).length,
    state: today.state,
    progress_pct: core?.progress_pct ?? 0,
    picks: today.picks.map((pick): HomePick => {
      const cell_id = cells.get(pick.goal.id) ?? null;
      const habit = pick.habit ? habitDays.get(pick.goal.id) : undefined;
      return {
        goal_id: pick.goal.id,
        cell_id,
        kind: pick.habit ? 'habit' : 'goal',
        can_add_progress: !pick.habit && !pick.done_today,
        habit_week:
          habit && habit.week_target !== null
            ? { done: habit.week_done ?? 0, target: habit.week_target }
            : null,
        week_note: habit ? shortWeekNote(habit) : null,
        title: pick.goal.title,
        area_title: pick.area?.title ?? null,
        progress_pct: pick.goal.progress_pct,
        reason: pick.reason,
        reason_text: pick.done_today
          ? pick.habit
            ? HABIT_DONE_TODAY_TEXT
            : DONE_TODAY_TEXT
          : describeReason(pick, habit),
        done: pick.done_today,
        days_left: pick.days_left,
        days_untouched: pick.days_untouched,
        repeat: pick.habit ? ruleOf(pick.goal.id) : null,
        time_of_day: pick.goal.time_of_day ?? 'any',
        due_date: pick.goal.target_date,
      };
    }),
    done_count: today.done_count,
    due_habits_not_shown: today.due_habits_not_shown,
    recent: recentChanges(
      detail,
      logs,
      RECENT_CHANGE_COUNT,
      new Set(habits.rules.map((rule) => rule.goal_node_id)),
    ),
  };
}
