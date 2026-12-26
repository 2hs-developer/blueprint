import type { GoalRepeatRule, HabitCheck } from '@blueprint/shared-types';
import { buildGoalTree, type GoalLike } from '../goal-graph/tree.js';
import { weekStart } from '../habits/dates.js';
import { localDateOf, type TodayLog } from './today.js';

export interface WeekDoneInput {
  /** Every goal of the board, with its current progress. */
  goals: readonly GoalLike[];
  /** At least each goal's latest progress change, as the home reads them. */
  logs: readonly TodayLog[];
  /** The board's repeat rules: a goal with one counts by its checks only. */
  rules: readonly Pick<GoalRepeatRule, 'goal_node_id'>[];
  /** At least the checks of the week that holds `today`. */
  checks: readonly Pick<HabitCheck, 'check_date'>[];
  /** The user's local calendar date, YYYY-MM-DD. */
  today: string;
  utcOffsetMinutes: number;
}

/**
 * How many things were done this week, Monday to `today`: habit checks (each
 * one, also beyond an N-per-week target) plus action goals that do not repeat
 * and were finished. Nothing taken back counts: unchecking removes the check,
 * and a goal counts only while it is complete.
 *
 * A goal was finished when its latest change that is not an undo completed it.
 * So the rows the home already reads (today's logs and each goal's latest
 * change before today) are enough. The price: a goal finished this week,
 * lowered by hand and put back with an undo is left out.
 */
export function countDoneThisWeek(input: WeekDoneInput): number {
  const { goals, logs, rules, checks, today, utcOffsetMinutes } = input;
  const monday = weekStart(today);
  const checked = checks.filter(
    ({ check_date }) => check_date >= monday && check_date <= today,
  ).length;

  const latest = new Map<string, TodayLog>();
  for (const log of logs) {
    if (log.is_undo || log.previous_pct === log.new_pct) continue;
    const current = latest.get(log.goal_node_id);
    if (!current || Date.parse(log.logged_at) > Date.parse(current.logged_at)) {
      latest.set(log.goal_node_id, log);
    }
  }
  const repeating = new Set(rules.map((rule) => rule.goal_node_id));
  const tree = buildGoalTree(goals);
  const finished = goals.filter((goal) => {
    if (goal.level !== 'action' || repeating.has(goal.id)) return false;
    if (goal.progress_pct < 100 || tree.childrenOf(goal.id).length > 0) return false;
    const log = latest.get(goal.id);
    return (
      log !== undefined &&
      !log.habit_date &&
      log.new_pct >= 100 &&
      localDateOf(log.logged_at, utcOffsetMinutes) >= monday
    );
  }).length;
  return checked + finished;
}
