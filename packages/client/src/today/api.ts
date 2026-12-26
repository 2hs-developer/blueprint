import { clampPct } from '@blueprint/core';
import { ProgressLogSchema, type Cell, type ProgressLog } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import type { BoardsApi } from '../boards/api.js';
import {
  PROGRESS_STEP,
  buildHomeModel,
  type HomeModel,
  type RecentChange,
  type TodayClock,
} from './model.js';

/**
 * How far back the home reads progress history. A started goal with no change
 * inside the window is ranked by its creation date instead, which is at least
 * as old, so it still counts as long untouched.
 */
export const HOME_LOG_WINDOW_DAYS = 90;
/** One page of the API. Newest first, so today's logs are always included. */
export const HOME_LOG_LIMIT = 1000;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Data access for the home ("오늘 할 것"). Reads only tables the signed-in
 * user may read (RLS); the list itself is computed from that server data, so
 * every device shows the same one. Writes go through `BoardsApi.saveProgress`.
 */
export function createTodayApi(client: SupabaseClient, boards: BoardsApi) {
  /** Progress history of one board inside the window, newest first. */
  async function listBoardLogs(boardId: string, now: string): Promise<ProgressLog[]> {
    const since = new Date(Date.parse(now) - HOME_LOG_WINDOW_DAYS * MS_PER_DAY).toISOString();
    const { data, error } = await client
      .from('progress_logs')
      .select('*, goal_nodes!inner(board_id)')
      .eq('goal_nodes.board_id', boardId)
      .gte('logged_at', since)
      .order('logged_at', { ascending: false })
      .limit(HOME_LOG_LIMIT);
    // A malformed id is simply a board that does not exist.
    if (error?.code === '22P02') return [];
    if (error) throw toAppError(error);
    return ProgressLogSchema.array().parse(data ?? []);
  }

  return {
    listBoardLogs,

    /** The home of one board. Returns null when the board does not exist. */
    async getHome(boardId: string, clock: TodayClock, limit?: number): Promise<HomeModel | null> {
      const [detail, logs] = await Promise.all([
        boards.getBoard(boardId),
        listBoardLogs(boardId, clock.now),
      ]);
      if (!detail) return null;
      return buildHomeModel(detail, logs, clock, limit);
    },

    /** Marks a goal complete (100%). */
    completeGoal(cellId: string): Promise<Cell> {
      return boards.saveProgress(cellId, { status: 'done' });
    },

    /** Adds one step (10 points) to a goal's progress; reaching 100 completes it. */
    addProgress(cellId: string, currentPct: number, step: number = PROGRESS_STEP): Promise<Cell> {
      return boards.saveProgress(cellId, { progress_pct: clampPct(currentPct + step) });
    },

    /**
     * Puts a goal back to the progress it had before a recent change. The
     * undo is itself recorded as a change, so it can be undone too.
     */
    undoChange(change: RecentChange): Promise<Cell> {
      if (!change.undoable || change.cell_id === null) {
        return Promise.reject(
          new AppError('invalid_input', '그 뒤에 다시 바뀌어서 되돌릴 수 없어요.'),
        );
      }
      return boards.saveProgress(change.cell_id, { progress_pct: change.previous_pct });
    },
  };
}

export type TodayApi = ReturnType<typeof createTodayApi>;
