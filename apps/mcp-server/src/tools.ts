import {
  itemState,
  pickFocusGoals,
  placementsFromCells,
  progressOptionsFor,
  projectMandalart,
  type MandalartCell,
} from '@blueprint/core';
import {
  CellFieldsSchema,
  CreateBoardInputSchema,
  CreateContextualReminderInputSchema,
  GetBoardInputSchema,
  GetStaleOrFocusGoalsInputSchema,
  GoalLevelSchema,
  GoalStatusSchema,
  IdSchema,
  ListBoardsInputSchema,
  PositionIndexSchema,
  ProgressPctSchema,
  UpdateProgressInputSchema,
  UpsertCellInputSchema,
  type Board,
  type Cell,
  type GoalNode,
  type McpToolName,
} from '@blueprint/shared-types';
import { z } from 'zod';
import { requireScope, type AuthContext, type McpScope } from './auth.js';
import { RpcError, type Rpc } from './rpc.js';

export interface ToolContext {
  rpc: Rpc;
  auth: AuthContext;
  /** Current time as ISO string; injectable for tests. */
  now: () => string;
  /**
   * Receives the tool name and outcome — never arguments or tokens. `detail`
   * is the internal cause of an unexpected failure; it is never sent to the caller.
   */
  log: (entry: {
    tool: string;
    ok: boolean;
    code?: string;
    detail?: string;
    via: 'mcp' | 'rest';
  }) => void;
}

/**
 * One tool, defined once. The MCP endpoint and the REST endpoint both run
 * `parse` (the shared Zod schema) and then `execute`, so they cannot drift.
 */
export interface ToolDefinition {
  name: McpToolName;
  title: string;
  description: string;
  scope: McpScope;
  /** Flat object shape advertised to clients (MCP inputSchema, REST catalog). */
  inputShape: z.ZodRawShape;
  /** Full validation, including rules a flat shape cannot express. */
  parse: (raw: unknown) => unknown;
  execute: (input: never, context: ToolContext) => Promise<Record<string, unknown>>;
}

export type ToolOutcome =
  { ok: true; data: Record<string, unknown> } | { ok: false; code: string; message: string };

interface BoardBundle {
  board: Board;
  goal_nodes: GoalNode[];
  cells: Cell[];
  last_activity: Record<string, string>;
}

function describeCell(cell: MandalartCell<GoalNode>, cellIdByGoal: Map<string, string>) {
  if (!cell.goal) return null;
  return {
    cell_id: cellIdByGoal.get(cell.goal.id) ?? null,
    level: cell.level,
    position_index: cell.position_index,
    title: cell.goal.title,
    memo: cell.goal.memo,
    status: cell.status,
    progress_pct: cell.progress_pct,
    /** True when progress is calculated from the goals under it (not editable). */
    progress_is_calculated: cell.derived,
    target_date: cell.goal.target_date,
  };
}

async function loadBoard(context: ToolContext, boardId: string) {
  const bundle = (await context.rpc('mcp_get_board', {
    p_user_id: context.auth.userId,
    p_board_id: boardId,
  })) as BoardBundle;
  const projection = projectMandalart(
    bundle.goal_nodes,
    placementsFromCells(bundle.cells),
    // Counts the way the database does, which depends on when the plan was made.
    progressOptionsFor(bundle.board),
  );
  const cellIdByGoal = new Map(bundle.cells.map((cell) => [cell.goal_node_id, cell.id]));
  return { bundle, projection, cellIdByGoal };
}

function define<S extends z.ZodType>(
  definition: Omit<ToolDefinition, 'parse' | 'execute'> & {
    schema: S;
    execute: (input: z.infer<S>, context: ToolContext) => Promise<Record<string, unknown>>;
  },
): ToolDefinition {
  const { schema, execute, ...rest } = definition;
  return {
    ...rest,
    parse: (raw) => schema.parse(raw ?? {}),
    execute: execute as ToolDefinition['execute'],
  };
}

/** The seven Phase 1 tools (PRD 5.1). Names and inputs are fixed. */
export const TOOLS: readonly ToolDefinition[] = [
  define({
    name: 'list_boards',
    title: '보드 목록',
    description:
      "List the user's plan boards with the core goal and overall achievement (%). Archived boards are left out unless include_archived is true.",
    scope: 'read',
    inputShape: ListBoardsInputSchema.shape,
    schema: ListBoardsInputSchema,
    execute: async (input, { rpc, auth }) => ({
      boards: await rpc('mcp_list_boards', {
        p_user_id: auth.userId,
        p_include_archived: input.include_archived ?? false,
      }),
    }),
  }),

  define({
    name: 'get_board',
    title: '보드 보기',
    description:
      'Read one mandalart board: the core goal, its 8 areas (sub goals) and their actions with progress. Pass sub_goal_id (the cell_id of a sub goal) to read only that 3x3 area. Empty squares are listed as free positions. more_areas, when present, are areas the user wrote below the board: they count in the achievement, but have no cell_id and are changed in the app only.',
    scope: 'read',
    inputShape: GetBoardInputSchema.shape,
    schema: GetBoardInputSchema,
    execute: async (input, context) => {
      const { bundle, projection, cellIdByGoal } = await loadBoard(context, input.board_id);
      const areas = projection.areas
        .filter((area) => area.sub.goal !== null)
        .map((area) => ({
          ...describeCell(area.sub, cellIdByGoal),
          actions: area.actions.flatMap((cell) => describeCell(cell, cellIdByGoal) ?? []),
          free_action_positions: area.actions
            .filter((cell) => cell.goal === null)
            .map((cell) => cell.position_index),
        }));
      const selected = input.sub_goal_id
        ? areas.filter((area) => area.cell_id === input.sub_goal_id)
        : areas;
      if (input.sub_goal_id && selected.length === 0) {
        throw new RpcError('cell_not_found: sub_goal_id is not a sub goal of this board');
      }
      return {
        board: {
          id: bundle.board.id,
          title: bundle.board.title,
          year: bundle.board.year,
          is_archived: bundle.board.is_archived,
          achievement_pct: projection.achievement_pct,
          filled_cells: projection.filled_cells,
          total_cells: projection.total_cells,
        },
        core: describeCell(projection.core, cellIdByGoal),
        areas: selected,
        free_sub_goal_positions: projection.areas
          .filter((area) => area.sub.goal === null)
          .map((area) => area.position_index),
        // Only in plans that have them. They count, but have no cell to address.
        ...(projection.more_areas.length > 0 && !input.sub_goal_id
          ? {
              more_areas: projection.more_areas.map((area) => ({
                title: area.goal.title,
                progress_pct: area.achievement_pct,
                actions: area.actions.map(({ title, status, progress_pct, target_date }) => ({
                  title,
                  status,
                  progress_pct,
                  target_date,
                })),
              })),
            }
          : {}),
      };
    },
  }),

  define({
    name: 'create_board',
    title: '보드 만들기',
    description:
      'Create a new board with its core goal. Optionally pass up to 8 sub_goals, each { title, actions?: string[] } with up to 8 action titles, to draft the whole mandalart at once.',
    scope: 'write',
    inputShape: CreateBoardInputSchema.shape,
    schema: CreateBoardInputSchema,
    execute: async (input, context) => {
      const boardId = (await context.rpc('mcp_create_board', {
        p_user_id: context.auth.userId,
        p_title: input.title,
        p_year: input.year,
        p_core_goal: input.core_goal,
        p_sub_goals: input.sub_goals ?? [],
      })) as string;
      const { projection } = await loadBoard(context, boardId);
      return { board_id: boardId, filled_cells: projection.filled_cells };
    },
  }),

  define({
    name: 'upsert_cell',
    title: '칸 만들기·고치기',
    description:
      'Create or edit one goal. Address it by cell_id, or by level + parent_id + position_index (0-3 and 5-8; 4 is the parent itself). level "sub" goes under the core goal cell, "action" under a sub goal cell. fields: title, memo, target_date (YYYY-MM-DD), color (#RRGGBB).',
    scope: 'write',
    inputShape: {
      board_id: IdSchema,
      cell_id: IdSchema.optional(),
      level: GoalLevelSchema.optional(),
      parent_id: IdSchema.optional(),
      position_index: PositionIndexSchema.optional(),
      fields: CellFieldsSchema,
    },
    schema: UpsertCellInputSchema,
    execute: async (input, { rpc, auth }) => {
      const byId = 'cell_id' in input;
      const cell = await rpc('mcp_upsert_cell', {
        p_user_id: auth.userId,
        p_board_id: input.board_id,
        p_fields: input.fields,
        p_cell_id: byId ? input.cell_id : null,
        p_level: byId ? null : input.level,
        p_parent_id: byId ? null : (input.parent_id ?? null),
        p_position_index: byId ? null : input.position_index,
      });
      return { cell };
    },
  }),

  define({
    name: 'update_progress',
    title: '진행률 바꾸기',
    description:
      'Set progress (0-100) and/or status (todo, in_progress, done) of a goal and add an optional note to its history. Only goals without goals under them can be set; a goal that has children is calculated automatically and the call is refused with derived_progress_locked. A goal that repeats (a habit) is refused with habit_progress_locked: its progress comes from the daily checks the user makes in the app.',
    scope: 'write',
    inputShape: {
      cell_id: IdSchema,
      progress_pct: ProgressPctSchema.optional(),
      status: GoalStatusSchema.optional(),
      note: z.string().max(2000).optional(),
    },
    schema: UpdateProgressInputSchema,
    execute: async (input, context) => {
      const cell = (await context.rpc('mcp_update_progress', {
        p_user_id: context.auth.userId,
        p_cell_id: input.cell_id,
        p_progress_pct: input.progress_pct ?? null,
        p_status: input.status ?? null,
        p_note: input.note ?? null,
      })) as Cell;
      const { projection } = await loadBoard(context, cell.board_id);
      return { cell, board_achievement_pct: projection.achievement_pct };
    },
  }),

  define({
    name: 'get_stale_or_focus_goals',
    title: '집중할 목표 찾기',
    description:
      'Suggest the goals that most need attention this week or month: overdue, due soon, never started or untouched for the timeframe. Returns up to limit goals (default 2) with the reason. A goal with cell_id null is one the user wrote below the board: it can be talked about, but no tool here can change it or set a reminder for it. Tell the user to do that in the app.',
    scope: 'read',
    inputShape: GetStaleOrFocusGoalsInputSchema.shape,
    schema: GetStaleOrFocusGoalsInputSchema,
    execute: async (input, context) => {
      const { bundle, projection, cellIdByGoal } = await loadBoard(context, input.board_id);
      // Only goals the user sees: on the board, or in the areas below it.
      const visible = new Set([
        ...projection.cells.flatMap((cell) => cell.goal?.id ?? []),
        ...projection.more_areas.flatMap((area) => [
          area.goal.id,
          ...area.actions.map((action) => action.id),
        ]),
      ]);
      const picked = pickFocusGoals(
        bundle.goal_nodes.filter((node) => visible.has(node.id)),
        bundle.last_activity,
        context.now(),
        input.timeframe,
        Number.POSITIVE_INFINITY,
      )
        // What the user put off for later does not need attention now.
        .filter((item) => itemState(item.goal) !== 'later')
        .slice(0, input.limit);
      const titleOf = new Map(bundle.goal_nodes.map((node) => [node.id, node.title]));
      return {
        timeframe: input.timeframe,
        goals: picked.map((item) => ({
          cell_id: cellIdByGoal.get(item.goal.id) ?? null,
          title: item.goal.title,
          level: item.goal.level,
          area: item.goal.parent_goal_id ? (titleOf.get(item.goal.parent_goal_id) ?? null) : null,
          status: item.goal.status,
          progress_pct: item.goal.progress_pct,
          target_date: item.goal.target_date,
          reason: item.reason,
          days_since_activity: item.days_since_activity,
          days_until_target: item.days_until_target,
        })),
      };
    },
  }),

  define({
    name: 'create_contextual_reminder',
    title: '맥락 리마인드 만들기',
    description:
      "Schedule a personal reminder for one goal. message is what the user will read; reason_context is why now, based on what you know about the user's situation; scheduled_for is an ISO 8601 time with offset.",
    scope: 'write',
    inputShape: CreateContextualReminderInputSchema.shape,
    schema: CreateContextualReminderInputSchema,
    execute: async (input, { rpc, auth }) => ({
      reminder: await rpc('mcp_create_reminder', {
        p_user_id: auth.userId,
        p_board_id: input.board_id,
        p_cell_id: input.cell_id,
        p_message: input.message,
        p_reason_context: input.reason_context,
        p_scheduled_for: input.scheduled_for,
      }),
    }),
  }),
];

export function findTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/**
 * Limits a person can act on: said in Korean so the agent can pass it on as is.
 * Keep in step with ERROR_MESSAGES in packages/client.
 */
const LIMIT_MESSAGES: Record<string, string> = {
  too_many_boards: '보드는 50개까지 만들 수 있어요. 안 쓰는 보드를 지우고 다시 시도해 주세요.',
  too_many_reminders: '리마인드가 너무 많이 쌓였어요. 지난 리마인드를 정리하고 다시 시도해 주세요.',
  too_many_progress_updates: '진행률을 너무 자주 바꿨어요. 한 시간쯤 뒤에 다시 시도해 주세요.',
  too_many_cell_updates:
    '한 시간에 고칠 수 있는 칸은 600개까지예요. 다음 정각이 지나면 다시 시도해 주세요.',
};

/** Scope check, validation, execution and logging — shared by MCP and REST. */
export async function runTool(
  tool: ToolDefinition,
  raw: unknown,
  context: ToolContext,
  via: 'mcp' | 'rest',
): Promise<ToolOutcome> {
  try {
    requireScope(context.auth, tool.scope);
    const data = await tool.execute(tool.parse(raw) as never, context);
    context.log({ tool: tool.name, ok: true, via });
    return { ok: true, data };
  } catch (error) {
    let code = 'internal_error';
    let message = 'unexpected error';
    let detail: string | undefined;
    if (error instanceof RpcError) {
      code = error.code;
      message = LIMIT_MESSAGES[code] ?? error.message;
      detail = error.detail;
    } else if (error instanceof z.ZodError) {
      code = 'invalid_input';
      message = error.issues
        .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
        .join('; ');
    } else {
      detail = error instanceof Error ? error.message : String(error);
    }
    context.log({ tool: tool.name, ok: false, code, via, ...(detail ? { detail } : {}) });
    return { ok: false, code, message };
  }
}
