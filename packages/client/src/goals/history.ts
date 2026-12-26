import type { ProgressLog } from '@blueprint/shared-types';
import type { BoardDetail } from '../boards/api.js';
import { recentChanges, type RecentChange } from '../today/model.js';

export interface GoalHistoryEntry {
  log_id: string;
  text: string;
  note: string | null;
  logged_at: string;
  /** Set on the entry that can be taken back; pass it to `TodayApi.undoChange`. */
  undo: RecentChange | null;
}

/**
 * The history of one goal as the sheet lists it, newest first. A change that
 * was undone and the undo itself are both left out, as if neither happened.
 */
export function goalHistory(
  detail: Pick<BoardDetail, 'goals' | 'cells'>,
  logs: readonly ProgressLog[],
  repeats: ReadonlySet<string>,
): GoalHistoryEntry[] {
  const byId = new Map(logs.map((log) => [log.id, log]));
  const changes = recentChanges(detail, logs, logs.length, repeats).map(
    (change): GoalHistoryEntry => ({
      log_id: change.log_id,
      text:
        change.habit_date === null
          ? `${change.previous_pct}% → ${change.new_pct}%`
          : `${habitDate(change.habit_date)}에 했어요`,
      note: byId.get(change.log_id)?.delta_note ?? null,
      logged_at: change.logged_at,
      undo: change.undoable ? change : null,
    }),
  );
  // A log that only carries a note (an AI can leave one) is still worth reading.
  const notes = logs
    .filter((log) => log.delta_note && log.previous_pct === log.new_pct && log.habit_date === null)
    .map((log): GoalHistoryEntry => ({
      log_id: log.id,
      text: log.delta_note ?? '',
      note: null,
      logged_at: log.logged_at,
      undo: null,
    }));
  return [...changes, ...notes].sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at));
}

function habitDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${month}월 ${day}일`;
}

type ProgressStep = Pick<ProgressLog, 'previous_pct' | 'new_pct' | 'is_undo'>;

/**
 * The progress a finished goal had just before it was completed, from its
 * history (newest first). 0 when the history does not say.
 */
export function progressBeforeDone(logs: readonly ProgressStep[]): number {
  return findProgressBeforeDone(logs) ?? 0;
}

/** The same, for a history that may be cut short: null when it does not say. */
export function findProgressBeforeDone(logs: readonly ProgressStep[]): number | null {
  const completion = logs.find(
    (log) => !log.is_undo && log.new_pct >= 100 && log.previous_pct < 100,
  );
  return completion?.previous_pct ?? null;
}
