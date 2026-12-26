import {
  WIDGET_SNAPSHOT_VERSION,
  type Reminder,
  type WidgetSnapshot,
} from '@blueprint/shared-types';
import type { BoardActivity } from '../reminders/load.js';
import { buildHomeModel, type TodayClock } from '../today/model.js';

/**
 * The widget summary of one board. Pure. Picks, reasons and percentages are
 * the home's own (`buildHomeModel`), so a widget never says something else.
 */
export function buildWidgetSnapshot(
  { detail, logs, week }: BoardActivity,
  clock: TodayClock,
  recentReminder: Pick<Reminder, 'id' | 'goal_node_id' | 'message'> | null = null,
): WidgetSnapshot {
  const home = buildHomeModel(detail, logs, clock, undefined, week);
  const goals = new Map(detail.goals.map((goal) => [goal.id, goal]));
  const colorOf = (goalId: string): string | null => {
    const goal = goals.get(goalId);
    const parent = goal?.parent_goal_id ? goals.get(goal.parent_goal_id) : undefined;
    return goal?.color ?? parent?.color ?? null;
  };
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    state: home.state,
    board: { id: home.board.id, title: home.board.title },
    date: clock.today,
    overall_progress_pct: home.progress_pct,
    today_focus_goals: home.picks.map((pick) => ({
      goal_id: pick.goal_id,
      cell_id: pick.cell_id,
      kind: pick.kind,
      title: pick.title,
      area_title: pick.area_title,
      color: colorOf(pick.goal_id),
      progress_pct: pick.progress_pct,
      reason_text: pick.reason_text,
      done: pick.done,
    })),
    done_count: home.done_count,
    areas: detail.goals
      .filter((goal) => goal.level === 'sub')
      .sort((a, b) => a.position_index - b.position_index || (a.id < b.id ? -1 : 1))
      .map((goal) => ({
        goal_id: goal.id,
        title: goal.title,
        color: goal.color,
        progress_pct: goal.progress_pct,
      })),
    recent_reminder: recentReminder && {
      id: recentReminder.id,
      goal_id: recentReminder.goal_node_id,
      message: recentReminder.message,
    },
    updated_at: clock.now,
  };
}

/**
 * The summary without a board. Write `signed_out` to the shared storage on
 * sign-out and account deletion, so no goal stays on the home screen.
 */
export function emptyWidgetSnapshot(
  state: 'signed_out' | 'no_board',
  clock: TodayClock,
): WidgetSnapshot {
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    state,
    board: null,
    date: clock.today,
    overall_progress_pct: 0,
    today_focus_goals: [],
    done_count: 0,
    areas: [],
    recent_reminder: null,
    updated_at: clock.now,
  };
}
