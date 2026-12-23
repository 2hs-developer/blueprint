import type { FocusTimeframe } from '@blueprint/shared-types';
import { buildGoalTree, type GoalLike } from '../goal-graph/tree.js';
import { daysSince, staleThresholdDays } from './logs.js';

/** Why a goal is suggested, most urgent first. */
export type FocusReason = 'overdue' | 'due_soon' | 'no_activity' | 'stale' | 'in_progress';

export interface FocusGoal<T> {
  goal: T;
  reason: FocusReason;
  /** Whole days since the last progress log; null when there is none. */
  days_since_activity: number | null;
  /** Whole days until `target_date` (negative when overdue); null without one. */
  days_until_target: number | null;
}

type FocusCandidate = GoalLike & { target_date?: string | null };

const REASON_ORDER: Record<FocusReason, number> = {
  overdue: 0,
  due_soon: 1,
  no_activity: 2,
  stale: 2,
  in_progress: 3,
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysUntil(date: string, now: string): number {
  const target = Date.parse(`${date}T23:59:59Z`);
  const diff = target - Date.parse(now);
  if (Number.isNaN(diff)) throw new RangeError('invalid date');
  return Math.floor(diff / MS_PER_DAY);
}

/**
 * Picks the goals that most need attention this week or month.
 *
 * Only goals the user acts on directly are considered: no children, not done.
 * Order: overdue, due within the timeframe, untouched or stale (longest
 * first), then goals already in progress. Ties keep board order.
 */
export function pickFocusGoals<T extends FocusCandidate>(
  nodes: readonly T[],
  lastActivity: Readonly<Record<string, string>> | ReadonlyMap<string, string>,
  now: string,
  timeframe: FocusTimeframe,
  limit = 2,
): FocusGoal<T>[] {
  const tree = buildGoalTree(nodes);
  const threshold = staleThresholdDays(timeframe);
  const activityOf = (id: string): string | undefined =>
    lastActivity instanceof Map
      ? lastActivity.get(id)
      : (lastActivity as Readonly<Record<string, string>>)[id];

  const ordered: T[] = [];
  const walk = (goal: T): void => {
    ordered.push(goal);
    for (const child of tree.childrenOf(goal.id)) walk(child);
  };
  for (const root of tree.roots) walk(root);

  const candidates = ordered
    .filter((goal) => tree.childrenOf(goal.id).length === 0 && goal.status !== 'done')
    .map((goal, index): FocusGoal<T> & { index: number } => {
      const last = activityOf(goal.id);
      const days_since_activity = last === undefined ? null : daysSince(last, now);
      const days_until_target = goal.target_date ? daysUntil(goal.target_date, now) : null;
      let reason: FocusReason;
      if (days_until_target !== null && days_until_target < 0) reason = 'overdue';
      else if (days_until_target !== null && days_until_target <= threshold) reason = 'due_soon';
      else if (days_since_activity === null) reason = 'no_activity';
      else if (days_since_activity >= threshold) reason = 'stale';
      else reason = 'in_progress';
      return { goal, reason, days_since_activity, days_until_target, index };
    });

  candidates.sort((a, b) => {
    const byReason = REASON_ORDER[a.reason] - REASON_ORDER[b.reason];
    if (byReason !== 0) return byReason;
    if (a.days_until_target !== null && b.days_until_target !== null) {
      if (a.days_until_target !== b.days_until_target) {
        return a.days_until_target - b.days_until_target;
      }
    }
    const idleA = a.days_since_activity ?? Number.POSITIVE_INFINITY;
    const idleB = b.days_since_activity ?? Number.POSITIVE_INFINITY;
    if (idleA !== idleB) return idleB > idleA ? 1 : -1;
    return a.index - b.index;
  });

  return candidates
    .slice(0, Math.max(0, limit))
    .map(({ goal, reason, days_since_activity, days_until_target }) => ({
      goal,
      reason,
      days_since_activity,
      days_until_target,
    }));
}
