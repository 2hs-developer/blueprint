import {
  BoardSchema,
  BoardViewSchema,
  CellSchema,
  GoalNodeSchema,
  ProgressLogSchema,
  type Board,
  type BoardView,
  type Cell,
  type CellFields,
  type GoalLevel,
  type GoalNode,
  type GoalPeriod,
  type GoalStatus,
  type ProgressLog,
  type RepeatRuleInput,
  type SubGoalDraft,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import { changeIdArg, type ChangeOptions } from '../change-id.js';

/** A board as the home list shows it. */
export interface BoardSummary {
  board: Board;
  /** Overall achievement (the core goal's calculated progress), 0-100. */
  achievement_pct: number;
}

/** Everything one board screen needs: the Goal Graph plus its views. */
export interface BoardDetail {
  board: Board;
  views: BoardView[];
  /** The canonical data. */
  goals: GoalNode[];
  /** The mandalart projection rows: where each goal sits, and its cell id. */
  cells: Cell[];
}

export interface NewBoardInput {
  title: string;
  year: number;
  core_goal: string;
  /** An AI draft of sub goals and actions (issue #8). */
  sub_goals?: SubGoalDraft[];
}

/** The repeat of one action in `NewBoardInput.sub_goals`; both count from 0. */
export interface NewBoardRepeat {
  sub: number;
  action: number;
  rule: RepeatRuleInput;
}

export interface NewBoardOptions extends ChangeOptions {
  /** Saved with the board, all or nothing. `from` is the user's local date. */
  repeats?: { from: string; list: readonly NewBoardRepeat[] };
}

/** Arguments are left out when not used, so such calls look as they always did. */
export const newBoardArgs = (options: NewBoardOptions): Record<string, unknown> => ({
  ...changeIdArg(options),
  ...(options.repeats?.list.length
    ? { p_repeats: options.repeats.list, p_repeats_from: options.repeats.from }
    : {}),
});

export interface ProgressChangeInput {
  progress_pct?: number;
  status?: GoalStatus;
  note?: string;
}

export interface ProgressChangeOptions extends ChangeOptions {
  /** The change takes an earlier one back; it is logged as an undo. */
  undo?: boolean;
  /** Refuse with `progress_changed` when the goal is not at this percentage any more. */
  expectedPct?: number;
}

/** Where a change was made; recorded in `progress_logs.source`. */
export type ClientSource = 'web' | 'app';

/**
 * Board data access shared by web and mobile. Reads come from the tables
 * (RLS limits them to the signed-in user); every goal write goes through the
 * database functions, which keep the Goal Graph, the mandalart cells and the
 * progress history in step.
 */
export function createBoardsApi(client: SupabaseClient, source: ClientSource) {
  async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw toAppError(error);
    return data as T;
  }

  const progressArgs = (change: ProgressChangeInput, options: ProgressChangeOptions) => ({
    p_progress_pct: change.progress_pct ?? null,
    p_status: change.status ?? null,
    p_note: change.note?.trim() || null,
    p_source: source,
    ...(options.undo ? { p_is_undo: true } : {}),
    ...changeIdArg(options),
    ...(options.expectedPct === undefined ? {} : { p_expected_pct: options.expectedPct }),
  });

  return {
    async listBoards(): Promise<BoardSummary[]> {
      const [boards, cores] = await Promise.all([
        client
          .from('boards')
          .select('*')
          .order('year', { ascending: false })
          .order('created_at', { ascending: false }),
        client.from('cells').select('board_id, progress_pct').eq('level', 'core'),
      ]);
      if (boards.error) throw toAppError(boards.error);
      if (cores.error) throw toAppError(cores.error);
      const progress = new Map<string, number>();
      for (const row of (cores.data ?? []) as { board_id: string; progress_pct: number }[]) {
        progress.set(row.board_id, row.progress_pct);
      }
      return BoardSchema.array()
        .parse(boards.data ?? [])
        .map((board) => ({ board, achievement_pct: progress.get(board.id) ?? 0 }));
    },

    /** Returns null when the board does not exist (or is someone else's). */
    async getBoard(boardId: string): Promise<BoardDetail | null> {
      const [board, views, goals, cells] = await Promise.all([
        client.from('boards').select('*').eq('id', boardId).maybeSingle(),
        client.from('board_views').select('*').eq('board_id', boardId).order('created_at'),
        client.from('goal_nodes').select('*').eq('board_id', boardId),
        client.from('cells').select('*').eq('board_id', boardId),
      ]);
      for (const result of [board, views, goals, cells]) {
        // A malformed id is simply a board that does not exist.
        if (result.error?.code === '22P02') return null;
        if (result.error) throw toAppError(result.error);
      }
      if (!board.data) return null;
      return {
        board: BoardSchema.parse(board.data),
        // A view this version does not know is left out: the board opens as 9칸 표.
        views: (views.data ?? []).flatMap((row) => BoardViewSchema.safeParse(row).data ?? []),
        goals: GoalNodeSchema.array().parse(goals.data ?? []),
        cells: CellSchema.array().parse(cells.data ?? []),
      };
    },

    /**
     * Creates a board with its core goal. Returns the new board id; with the
     * change id of a board already made, that board's id.
     */
    createBoard(input: NewBoardInput, options: NewBoardOptions = {}): Promise<string> {
      return rpc<string>('create_board', {
        p_title: input.title,
        p_year: input.year,
        p_core_goal: input.core_goal,
        p_sub_goals: input.sub_goals ?? [],
        ...newBoardArgs(options),
      });
    },

    async updateBoard(
      boardId: string,
      values: Partial<Pick<Board, 'title' | 'is_archived' | 'theme_color'>>,
    ): Promise<Board> {
      const { data, error } = await client
        .from('boards')
        .update(values)
        .eq('id', boardId)
        .select('*')
        .maybeSingle();
      if (error) throw toAppError(error);
      if (!data) throw new AppError('not_found');
      return BoardSchema.parse(data);
    },

    async deleteBoard(boardId: string): Promise<void> {
      const { error } = await client.from('boards').delete().eq('id', boardId);
      if (error) throw toAppError(error);
    },

    /** Copies a board. `resetProgress` starts the copy at 0%. Returns the new id. */
    duplicateBoard(
      boardId: string,
      options: { title?: string; resetProgress?: boolean } = {},
    ): Promise<string> {
      return rpc<string>('duplicate_board', {
        p_board_id: boardId,
        p_title: options.title ?? null,
        p_reset_progress: options.resetProgress ?? false,
      });
    },

    /** Edits title, memo, target date or colour of an existing goal. */
    async saveGoal(boardId: string, cellId: string, fields: CellFields): Promise<Cell> {
      return CellSchema.parse(
        await rpc('upsert_cell', { p_board_id: boardId, p_fields: fields, p_cell_id: cellId }),
      );
    },

    /** Fills an empty square with a new goal. */
    async addGoal(
      boardId: string,
      place: { level: Exclude<GoalLevel, 'core'>; parentCellId: string; position: number },
      title: string,
    ): Promise<Cell> {
      return CellSchema.parse(
        await rpc('upsert_cell', {
          p_board_id: boardId,
          p_fields: { title },
          p_level: place.level,
          p_parent_id: place.parentCellId,
          p_position_index: place.position,
        }),
      );
    },

    /** Direct progress input, for a goal without sub goals (PRD 4.4). */
    async saveProgress(
      cellId: string,
      change: ProgressChangeInput,
      options: ProgressChangeOptions = {},
    ): Promise<Cell> {
      return CellSchema.parse(
        await rpc('update_progress', {
          p_cell_id: cellId,
          ...progressArgs(change, options),
        }),
      );
    },

    /** `saveProgress` by goal id, for an item without a mandalart cell. */
    async saveItemProgress(
      goalId: string,
      change: ProgressChangeInput,
      options: ProgressChangeOptions = {},
    ): Promise<GoalNode> {
      return GoalNodeSchema.parse(
        await rpc('update_item_progress', {
          p_goal_id: goalId,
          ...progressArgs(change, options),
        }),
      );
    },

    async setPeriod(cellId: string, period: GoalPeriod | null): Promise<GoalNode> {
      return GoalNodeSchema.parse(
        await rpc('set_goal_period', { p_cell_id: cellId, p_period: period }),
      );
    },

    /** Empties a square: removes the goal and everything under it. */
    async deleteGoal(cellId: string): Promise<void> {
      await rpc('delete_cell', { p_cell_id: cellId });
    },

    async listLogs(goalId: string): Promise<ProgressLog[]> {
      const { data, error } = await client
        .from('progress_logs')
        .select('*')
        .eq('goal_node_id', goalId)
        .order('logged_at', { ascending: false })
        .limit(30);
      if (error) throw toAppError(error);
      return ProgressLogSchema.array().parse(data ?? []);
    },
  };
}

export type BoardsApi = ReturnType<typeof createBoardsApi>;
