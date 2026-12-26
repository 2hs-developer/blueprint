import { clampPct } from '@blueprint/core';
import {
  IdSchema,
  ProgressLogSchema,
  TimestampSchema,
  type ProgressLog,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import type { BoardDetail, BoardsApi } from '../boards/api.js';
import type { HabitsApi, HabitWeek } from '../boards/habits.js';
import { progressBeforeDone } from '../goals/history.js';
import type { LastWork } from './home.js';
import {
  PROGRESS_STEP,
  buildHomeModel,
  type HomeModel,
  type HomePick,
  type RecentChange,
  type TodayClock,
} from './model.js';

/**
 * The most logs of one day the home reads, newest first. The server allows
 * 600 progress changes an hour, so a day beyond this is not normal use.
 */
export const HOME_TODAY_LOG_LIMIT = 1000;

const MS_PER_MINUTE = 60 * 1000;

/** The instant the user's local day began, ISO 8601. */
export function startOfLocalDay(clock: Pick<TodayClock, 'today' | 'utcOffsetMinutes'>): string {
  const midnightUtc = Date.parse(`${clock.today}T00:00:00Z`);
  if (Number.isNaN(midnightUtc)) throw new AppError('invalid_input');
  return new Date(midnightUtc - clock.utcOffsetMinutes * MS_PER_MINUTE).toISOString();
}

/** The home of one board, with the data the goal sheet needs on top of it. */
export interface OpenedHome {
  model: HomeModel;
  detail: BoardDetail;
  week: HabitWeek;
  /**
   * Today's logs plus each goal's latest change before today: with
   * `detail.goals` and `week`, all that `countDoneThisWeek` needs.
   */
  logs: ProgressLog[];
}

const cannotUndo = () => new AppError('invalid_input', '그 뒤에 다시 바뀌어서 되돌릴 수 없어요.');

/**
 * Data access for the home ("오늘 할 것"). Reads only what the signed-in user
 * may read (RLS); the list itself is computed from that server data, so
 * every device shows the same one.
 *
 * History is read in two bounded steps instead of one long window:
 *   - today's logs (start-of-day progress, what was done today), and
 *   - each goal's latest change before today (`goal_last_progress_logs`, at
 *     most one row per goal), which says when a goal was last touched.
 * "최근 바뀐 것" is made of those rows, so it lists everything from today and,
 * from earlier days, the latest change of each goal.
 *
 * Writes go through `BoardsApi.saveProgress` for goals and through
 * `HabitsApi` for habits (a habit is completed by checking today's date).
 */
export function createTodayApi(client: SupabaseClient, boards: BoardsApi, habits: HabitsApi) {
  /** Every log of the board since the user's day began, newest first. */
  async function listTodayLogs(boardId: string, dayStart: string): Promise<ProgressLog[]> {
    const { data, error } = await client
      .from('progress_logs')
      .select('*, goal_nodes!inner(board_id)')
      .eq('goal_nodes.board_id', boardId)
      .gte('logged_at', dayStart)
      .order('logged_at', { ascending: false })
      .limit(HOME_TODAY_LOG_LIMIT);
    if (error) throw toAppError(error);
    return ProgressLogSchema.array().parse(data ?? []);
  }

  /** Per goal, its latest change before the user's day began. */
  async function listLastLogs(boardId: string, dayStart: string): Promise<ProgressLog[]> {
    const { data, error } = await client.rpc('goal_last_progress_logs', {
      p_board_id: boardId,
      p_before: dayStart,
    });
    if (error) throw toAppError(error);
    return ProgressLogSchema.array().parse(data ?? []);
  }

  /** Like `getHome`, but also hands over the board it was computed from. */
  async function openHome(
    boardId: string,
    clock: TodayClock,
    limit?: number,
  ): Promise<OpenedHome | null> {
    // A malformed id is simply a board that does not exist.
    if (!IdSchema.safeParse(boardId).success) return null;
    const dayStart = startOfLocalDay(clock);
    const [detail, todayLogs, lastLogs, week] = await Promise.all([
      boards.getBoard(boardId),
      listTodayLogs(boardId, dayStart),
      listLastLogs(boardId, dayStart),
      habits.listWeek(boardId, clock.today),
    ]);
    if (!detail) return null;
    const logs = [...todayLogs, ...lastLogs];
    const model = buildHomeModel(detail, logs, clock, limit, week);
    return { model, detail, week, logs };
  }

  return {
    listTodayLogs,
    listLastLogs,
    openHome,

    /** The home of one board. Returns null when the board does not exist. */
    async getHome(boardId: string, clock: TodayClock, limit?: number): Promise<HomeModel | null> {
      return (await openHome(boardId, clock, limit))?.model ?? null;
    },

    /**
     * The board (not archived) whose progress changed last, and when; null when
     * nothing was done yet. Pass it to `chooseHomeBoard`.
     */
    async lastWorkedOnBoard(): Promise<LastWork | null> {
      const { data, error } = await client
        .from('progress_logs')
        .select('logged_at, goal_nodes!inner(board_id, boards!inner(is_archived))')
        .eq('goal_nodes.boards.is_archived', false)
        .order('logged_at', { ascending: false })
        .limit(1);
      if (error) throw toAppError(error);
      const row = (data ?? [])[0] as
        { logged_at?: unknown; goal_nodes?: { board_id?: unknown } } | undefined;
      const board = IdSchema.safeParse(row?.goal_nodes?.board_id);
      const at = TimestampSchema.safeParse(row?.logged_at);
      return board.success && at.success ? { board_id: board.data, logged_at: at.data } : null;
    },

    /**
     * Marks a pick done: a goal goes to 100%, a habit gets today's date
     * checked (its percentage follows from its checks).
     */
    async completeGoal(
      pick: Pick<HomePick, 'kind' | 'goal_id' | 'cell_id'>,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<void> {
      if (pick.kind === 'habit') {
        await habits.check(pick.goal_id, clock.today);
        return;
      }
      if (pick.cell_id === null) throw new AppError('invalid_input');
      await boards.saveProgress(pick.cell_id, { status: 'done' });
    },

    /**
     * Takes a completion back: a goal returns to the progress it had before it
     * was completed (from its history), a habit loses today's check.
     */
    async uncompleteGoal(
      pick: Pick<HomePick, 'kind' | 'goal_id' | 'cell_id'>,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<void> {
      if (pick.kind === 'habit') {
        await habits.uncheck(pick.goal_id, clock.today);
        return;
      }
      if (pick.cell_id === null) throw new AppError('invalid_input');
      const before = progressBeforeDone(await boards.listLogs(pick.goal_id));
      await boards.saveProgress(
        pick.cell_id,
        before === 0 ? { progress_pct: 0, status: 'todo' } : { progress_pct: before },
        { undo: true },
      );
    },

    /** Takes today's check of a habit pick back. */
    async uncheckHabit(
      pick: Pick<HomePick, 'kind' | 'goal_id'>,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<void> {
      if (pick.kind !== 'habit') throw new AppError('invalid_input');
      await habits.uncheck(pick.goal_id, clock.today);
    },

    /**
     * Adds one step (10 points) to a goal's progress; reaching 100 completes
     * it. Not for habits or finished picks: see `HomePick.can_add_progress`.
     */
    async addProgress(
      pick: Pick<HomePick, 'cell_id' | 'progress_pct' | 'can_add_progress'>,
      step: number = PROGRESS_STEP,
    ): Promise<void> {
      if (!pick.can_add_progress || pick.cell_id === null) throw new AppError('invalid_input');
      await boards.saveProgress(pick.cell_id, {
        progress_pct: clampPct(pick.progress_pct + step),
      });
    },

    /**
     * Takes a recent change back. A goal returns to the progress it had
     * before (and to "not started" when that was 0%); the write is logged as
     * an undo, so it neither counts as working on the goal nor shows up as a
     * recent change. A habit check is undone by unchecking its date.
     */
    async undoChange(change: RecentChange): Promise<void> {
      if (!change.undoable) throw cannotUndo();
      if (change.kind === 'habit') {
        if (change.habit_date === null) throw cannotUndo();
        await habits.uncheck(change.goal_id, change.habit_date);
        return;
      }
      if (change.cell_id === null) throw cannotUndo();
      await boards.saveProgress(
        change.cell_id,
        change.previous_pct === 0
          ? { progress_pct: 0, status: 'todo' }
          : { progress_pct: change.previous_pct },
        { undo: true },
      );
    },
  };
}

export type TodayApi = ReturnType<typeof createTodayApi>;
