import {
  localDateOf,
  pickTodayGoals,
  summarizeActivity,
  type TodayPick,
  type TodayReason,
  type TodayState,
} from '@blueprint/core';
import type { Board, GoalNode, ProgressLog } from '@blueprint/shared-types';
import type { BoardDetail } from '../boards/api.js';

/** How many recent changes the home shows. */
export const RECENT_CHANGE_COUNT = 4;
/** One tap on "+10%". */
export const PROGRESS_STEP = 10;

/**
 * The moment the home is computed for. Always passed in, so the list can be
 * tested and both clients agree on what "today" is.
 */
export interface TodayClock {
  /** The current instant, ISO 8601. */
  now: string;
  /** The user's local calendar date, YYYY-MM-DD. */
  today: string;
  /** Local time minus UTC in minutes: 540 for Korea. */
  utcOffsetMinutes: number;
}

/** The clock of this device. The only place that reads the device time zone. */
export function deviceClock(date: Date = new Date()): TodayClock {
  const utcOffsetMinutes = -date.getTimezoneOffset();
  const now = date.toISOString();
  return { now, today: localDateOf(now, utcOffsetMinutes), utcOffsetMinutes };
}

export interface HomePick {
  goal_id: string;
  /** Addresses writes. Null while the mandalart cell is missing; then the row is read-only. */
  cell_id: string | null;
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
}

export interface RecentChange {
  log_id: string;
  goal_id: string;
  cell_id: string | null;
  title: string;
  previous_pct: number;
  new_pct: number;
  logged_at: string;
  /** "완료했어요" or "30% → 40%". */
  text: string;
  /**
   * True only for the newest change of a goal whose progress is still what
   * that change set. Undoing an older one would overwrite later work.
   */
  undoable: boolean;
}

export interface HomeModel {
  board: Board;
  state: TodayState;
  /** Overall achievement: the core goal's calculated progress, 0-100. */
  progress_pct: number;
  picks: HomePick[];
  /** How many picks are done today. */
  done_count: number;
  recent: RecentChange[];
}

/** Why a goal is in today's list, in one short line. */
export function describeReason(
  pick: Pick<TodayPick<unknown>, 'reason' | 'days_left' | 'days_untouched' | 'start_pct'>,
): string {
  switch (pick.reason) {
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

export const DONE_TODAY_TEXT = '오늘 끝냈어요';

/** One recent change: "완료했어요" or "30% → 40%". */
export function describeChange(change: Pick<ProgressLog, 'previous_pct' | 'new_pct'>): string {
  return change.new_pct >= 100 ? '완료했어요' : `${change.previous_pct}% → ${change.new_pct}%`;
}

/**
 * The latest progress changes of a board, newest first. Note-only logs are
 * left out. `logs` may be in any order.
 */
export function recentChanges(
  detail: Pick<BoardDetail, 'goals' | 'cells'>,
  logs: readonly ProgressLog[],
  count: number = RECENT_CHANGE_COUNT,
): RecentChange[] {
  const goals = new Map<string, GoalNode>(detail.goals.map((goal) => [goal.id, goal]));
  const cells = new Map<string, string>(detail.cells.map((cell) => [cell.goal_node_id, cell.id]));
  const seen = new Set<string>();
  const changes: RecentChange[] = [];
  const ordered = logs
    .filter((log) => log.previous_pct !== log.new_pct)
    .map((log, index) => ({ log, index }))
    .sort((a, b) => Date.parse(b.log.logged_at) - Date.parse(a.log.logged_at) || a.index - b.index);
  for (const { log } of ordered) {
    const goal = goals.get(log.goal_node_id);
    if (!goal) continue;
    const newest = !seen.has(goal.id);
    seen.add(goal.id);
    if (changes.length >= count) continue;
    const cell_id = cells.get(goal.id) ?? null;
    changes.push({
      log_id: log.id,
      goal_id: goal.id,
      cell_id,
      title: goal.title,
      previous_pct: log.previous_pct,
      new_pct: log.new_pct,
      logged_at: log.logged_at,
      text: describeChange(log),
      undoable: newest && cell_id !== null && goal.progress_pct === log.new_pct,
    });
  }
  return changes;
}

/**
 * Everything the home shows for one board: today's picks with their reason,
 * the overall progress and the recent changes. Pure: same input, same model.
 */
export function buildHomeModel(
  detail: BoardDetail,
  logs: readonly ProgressLog[],
  clock: Pick<TodayClock, 'today' | 'utcOffsetMinutes'>,
  limit?: number,
): HomeModel {
  const cells = new Map<string, string>(detail.cells.map((cell) => [cell.goal_node_id, cell.id]));
  const today = pickTodayGoals({
    goals: detail.goals,
    activity: summarizeActivity(logs, clock.today, clock.utcOffsetMinutes),
    today: clock.today,
    utcOffsetMinutes: clock.utcOffsetMinutes,
    archived: detail.board.is_archived,
    ...(limit === undefined ? {} : { limit }),
  });
  const core = detail.goals.find((goal) => goal.level === 'core' && goal.parent_goal_id === null);
  return {
    board: detail.board,
    state: today.state,
    progress_pct: core?.progress_pct ?? 0,
    picks: today.picks.map((pick) => ({
      goal_id: pick.goal.id,
      cell_id: cells.get(pick.goal.id) ?? null,
      title: pick.goal.title,
      area_title: pick.area?.title ?? null,
      progress_pct: pick.goal.progress_pct,
      reason: pick.reason,
      reason_text: pick.done_today ? DONE_TODAY_TEXT : describeReason(pick),
      done: pick.done_today,
      days_left: pick.days_left,
      days_untouched: pick.days_untouched,
    })),
    done_count: today.done_count,
    recent: recentChanges(detail, logs),
  };
}
