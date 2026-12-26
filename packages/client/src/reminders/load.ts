import type { ReminderBoard } from '@blueprint/core';
import { IdSchema, type GoalNode, type ProgressLog } from '@blueprint/shared-types';
import type { BoardDetail, BoardsApi } from '../boards/api.js';
import type { HabitWeek, HabitsApi } from '../boards/habits.js';
import { startOfLocalDay, type TodayApi } from '../today/api.js';
import type { TodayClock } from '../today/model.js';

/** The server rows today's list, reminders and widgets are all computed from. */
export interface BoardActivity {
  detail: BoardDetail;
  /** Today's logs plus each goal's latest change before today. */
  logs: ProgressLog[];
  week: HabitWeek;
}

export interface ActivitySources {
  boards: Pick<BoardsApi, 'getBoard'>;
  today: Pick<TodayApi, 'listTodayLogs' | 'listLastLogs'>;
  habits: Pick<HabitsApi, 'listWeek'>;
}

/** Reads one board with the same bounded queries as the home. Null when it does not exist. */
export async function loadBoardActivity(
  { boards, today, habits }: ActivitySources,
  boardId: string,
  clock: TodayClock,
): Promise<BoardActivity | null> {
  if (!IdSchema.safeParse(boardId).success) return null;
  const dayStart = startOfLocalDay(clock);
  const [detail, todayLogs, lastLogs, week] = await Promise.all([
    boards.getBoard(boardId),
    today.listTodayLogs(boardId, dayStart),
    today.listLastLogs(boardId, dayStart),
    habits.listWeek(boardId, clock.today),
  ]);
  return detail && { detail, logs: [...todayLogs, ...lastLogs], week };
}

export function toReminderBoard({ detail, logs, week }: BoardActivity): ReminderBoard<GoalNode> {
  return {
    board: detail.board,
    goals: detail.goals,
    logs,
    rules: week.rules,
    checks: week.checks,
  };
}
