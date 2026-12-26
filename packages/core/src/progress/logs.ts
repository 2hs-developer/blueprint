import type { FocusTimeframe, ProgressLog, ProgressSource } from '@blueprint/shared-types';
import { clampPct } from './rules.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A `progress_logs` row before the database assigns its id. */
export type ProgressLogDraft = Omit<ProgressLog, 'id'>;

export interface ProgressChange {
  goal_node_id: string;
  cell_id?: string | null;
  previous_pct: number;
  new_pct: number;
  source: ProgressSource;
  note?: string | null;
  logged_at: string;
}

/** Signed change in percentage points. */
export function progressDelta(previousPct: number, newPct: number): number {
  return clampPct(newPct) - clampPct(previousPct);
}

/**
 * Builds the log row for a direct progress change.
 * Returns null when nothing changed and there is no note to keep.
 * Derived (parent) changes are not logged (PRD 4.4-7).
 */
export function buildProgressLog(change: ProgressChange): ProgressLogDraft | null {
  const previous_pct = clampPct(change.previous_pct);
  const new_pct = clampPct(change.new_pct);
  const note = change.note?.trim() ? change.note.trim() : null;
  if (previous_pct === new_pct && note === null) return null;
  return {
    cell_id: change.cell_id ?? null,
    goal_node_id: change.goal_node_id,
    delta_note: note,
    previous_pct,
    new_pct,
    source: change.source,
    habit_date: null,
    habit_checked: null,
    is_undo: false,
    logged_at: change.logged_at,
  };
}

/** Latest `logged_at` per goal. */
export function lastActivityByGoal(
  logs: readonly Pick<ProgressLog, 'goal_node_id' | 'logged_at'>[],
): Map<string, string> {
  const latest = new Map<string, string>();
  for (const log of logs) {
    const current = latest.get(log.goal_node_id);
    if (current === undefined || Date.parse(log.logged_at) > Date.parse(current)) {
      latest.set(log.goal_node_id, log.logged_at);
    }
  }
  return latest;
}

/** Whole days between two instants, never negative. */
export function daysSince(since: string, now: string): number {
  const diff = Date.parse(now) - Date.parse(since);
  if (Number.isNaN(diff)) throw new RangeError('invalid timestamp');
  return Math.max(0, Math.floor(diff / MS_PER_DAY));
}

/** Days without activity after which a goal counts as stale for a timeframe. */
export function staleThresholdDays(timeframe: FocusTimeframe): number {
  return timeframe === 'week' ? 7 : 30;
}

/** A goal is stale when it has no activity, or none within the timeframe. */
export function isStale(
  lastActivityAt: string | undefined,
  now: string,
  timeframe: FocusTimeframe,
): boolean {
  if (lastActivityAt === undefined) return true;
  return daysSince(lastActivityAt, now) >= staleThresholdDays(timeframe);
}
