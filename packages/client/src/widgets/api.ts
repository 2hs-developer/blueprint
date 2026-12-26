import { localDateOf } from '@blueprint/core';
import type { Reminder, WidgetSnapshot } from '@blueprint/shared-types';
import type { QuickActions } from '../reminders/actions.js';
import type { RemindersApi } from '../reminders/api.js';
import { loadBoardActivity, type ActivitySources, type BoardActivity } from '../reminders/load.js';
import { startOfLocalDay } from '../today/api.js';
import { dayOffsetOf, type TodayClock } from '../today/clock.js';
import { buildWidgetSnapshot, emptyWidgetSnapshot } from './model.js';

/** Today's latest shown and unanswered reminder whose goal is still open. */
function recentReminder(
  rows: readonly Reminder[],
  { detail }: BoardActivity,
  clock: TodayClock,
): Reminder | null {
  return (
    rows.find((row) => {
      if (row.board_id !== detail.board.id) return false;
      if (localDateOf(row.scheduled_for, dayOffsetOf(clock)) !== clock.today) return false;
      if (row.goal_node_id === null) return true;
      const goal = detail.goals.find(({ id }) => id === row.goal_node_id);
      return goal !== undefined && goal.status !== 'done';
    }) ?? null
  );
}

/**
 * What the app does for its home and lock screen widgets (REQ-15): read the
 * summary in one call, and complete or undo a goal with one tap. Pass quick
 * actions made with source `widget`, so the history says where the tap was.
 */
export function createWidgetsApi(
  sources: ActivitySources,
  reminders: Pick<RemindersApi, 'getSettings' | 'listReminders'>,
  actions: Pick<QuickActions, 'complete' | 'undoComplete'>,
) {
  async function getSnapshot(boardId: string | null, clock: TodayClock): Promise<WidgetSnapshot> {
    if (boardId === null) return emptyWidgetSnapshot('no_board', clock);
    const [activity, settings, shown] = await Promise.all([
      loadBoardActivity(sources, boardId, clock),
      reminders.getSettings(),
      reminders.listReminders({ statuses: ['sent'], since: startOfLocalDay(clock) }),
    ]);
    if (!activity) return emptyWidgetSnapshot('no_board', clock);
    return buildWidgetSnapshot(
      activity,
      clock,
      settings.reminders_enabled ? recentReminder(shown, activity, clock) : null,
    );
  }

  return {
    getSnapshot,

    /** One tap: marks the goal done and returns the new summary to store. */
    async complete(boardId: string, goalId: string, clock: TodayClock): Promise<WidgetSnapshot> {
      await actions.complete(goalId, clock);
      return getSnapshot(boardId, clock);
    },

    /** Takes the tap back and returns the new summary to store. */
    async undo(boardId: string, goalId: string, clock: TodayClock): Promise<WidgetSnapshot> {
      await actions.undoComplete(goalId, clock);
      return getSnapshot(boardId, clock);
    },
  };
}

export type WidgetsApi = ReturnType<typeof createWidgetsApi>;
