import {
  pickFocusGoals,
  placementsFromCells,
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
} from '@blueprint/shared-types';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { requireScope, type AuthContext } from './auth.js';
import { RpcError, type Rpc } from './rpc.js';

export interface ToolContext {
  rpc: Rpc;
  auth: AuthContext;
  /** Current time as ISO string; injectable for tests. */
  now: () => string;
  /** Receives the tool name and outcome only — never arguments or tokens. */
  log: (entry: { tool: string; ok: boolean; code?: string }) => void;
}

interface BoardBundle {
  board: Board;
  goal_nodes: GoalNode[];
  cells: Cell[];
  last_activity: Record<string, string>;
}

function ok(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function fail(code: string, message: string): CallToolResult {
  const error = { error: { code, message } };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(error) }] };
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
  const projection = projectMandalart(bundle.goal_nodes, placementsFromCells(bundle.cells));
  const cellIdByGoal = new Map(bundle.cells.map((cell) => [cell.goal_node_id, cell.id]));
  return { bundle, projection, cellIdByGoal };
}

/** Registers the seven Phase 1 tools (PRD 5.1). Names and inputs are fixed. */
export function registerTools(server: McpServer, context: ToolContext): void {
  const { rpc, auth } = context;

  const run =
    <T>(tool: string, scope: 'read' | 'write', handler: (input: T) => Promise<CallToolResult>) =>
    async (input: T): Promise<CallToolResult> => {
      try {
        requireScope(auth, scope);
        const result = await handler(input);
        context.log({ tool, ok: true });
        return result;
      } catch (error) {
        const code =
          error instanceof RpcError
            ? error.code
            : error instanceof z.ZodError
              ? 'invalid_input'
              : 'internal_error';
        const message =
          error instanceof RpcError
            ? error.message
            : error instanceof z.ZodError
              ? error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
              : 'unexpected error';
        context.log({ tool, ok: false, code });
        return fail(code, message);
      }
    };

  server.registerTool(
    'list_boards',
    {
      title: '보드 목록',
      description:
        "List the user's plan boards with the core goal and overall achievement (%). Archived boards are left out unless include_archived is true.",
      inputSchema: ListBoardsInputSchema.shape,
      annotations: { readOnlyHint: true },
    },
    run('list_boards', 'read', async (input: z.infer<typeof ListBoardsInputSchema>) => {
      const boards = await rpc('mcp_list_boards', {
        p_user_id: auth.userId,
        p_include_archived: input.include_archived ?? false,
      });
      return ok({ boards });
    }),
  );

  server.registerTool(
    'get_board',
    {
      title: '보드 보기',
      description:
        'Read one mandalart board: the core goal, its 8 areas (sub goals) and their actions with progress. Pass sub_goal_id (the cell_id of a sub goal) to read only that 3x3 area. Empty squares are listed as free positions.',
      inputSchema: GetBoardInputSchema.shape,
      annotations: { readOnlyHint: true },
    },
    run('get_board', 'read', async (input: z.infer<typeof GetBoardInputSchema>) => {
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
      return ok({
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
      });
    }),
  );

  server.registerTool(
    'create_board',
    {
      title: '보드 만들기',
      description:
        'Create a new board with its core goal. Optionally pass up to 8 sub_goals, each { title, actions?: string[] } with up to 8 action titles, to draft the whole mandalart at once.',
      inputSchema: CreateBoardInputSchema.shape,
    },
    run('create_board', 'write', async (input: z.infer<typeof CreateBoardInputSchema>) => {
      const boardId = (await rpc('mcp_create_board', {
        p_user_id: auth.userId,
        p_title: input.title,
        p_year: input.year,
        p_core_goal: input.core_goal,
        p_sub_goals: input.sub_goals ?? [],
      })) as string;
      const { projection } = await loadBoard(context, boardId);
      return ok({ board_id: boardId, filled_cells: projection.filled_cells });
    }),
  );

  server.registerTool(
    'upsert_cell',
    {
      title: '칸 만들기·고치기',
      description:
        'Create or edit one goal. Address it by cell_id, or by level + parent_id + position_index (0-3 and 5-8; 4 is the parent itself). level "sub" goes under the core goal cell, "action" under a sub goal cell. fields: title, memo, target_date (YYYY-MM-DD), color (#RRGGBB).',
      inputSchema: {
        board_id: IdSchema,
        cell_id: IdSchema.optional(),
        level: GoalLevelSchema.optional(),
        parent_id: IdSchema.optional(),
        position_index: PositionIndexSchema.optional(),
        fields: CellFieldsSchema,
      },
    },
    run('upsert_cell', 'write', async (raw: unknown) => {
      const input = UpsertCellInputSchema.parse(raw);
      const byId = 'cell_id' in input;
      const cell = (await rpc('mcp_upsert_cell', {
        p_user_id: auth.userId,
        p_board_id: input.board_id,
        p_fields: input.fields,
        p_cell_id: byId ? input.cell_id : null,
        p_level: byId ? null : input.level,
        p_parent_id: byId ? null : (input.parent_id ?? null),
        p_position_index: byId ? null : input.position_index,
      })) as Cell;
      return ok({ cell });
    }),
  );

  server.registerTool(
    'update_progress',
    {
      title: '진행률 바꾸기',
      description:
        'Set progress (0-100) and/or status (todo, in_progress, done) of a goal and add an optional note to its history. Only goals without goals under them can be set; a goal that has children is calculated automatically and the call is refused with derived_progress_locked.',
      inputSchema: {
        cell_id: IdSchema,
        progress_pct: ProgressPctSchema.optional(),
        status: GoalStatusSchema.optional(),
        note: z.string().max(2000).optional(),
      },
    },
    run('update_progress', 'write', async (raw: unknown) => {
      const input = UpdateProgressInputSchema.parse(raw);
      const cell = (await rpc('mcp_update_progress', {
        p_user_id: auth.userId,
        p_cell_id: input.cell_id,
        p_progress_pct: input.progress_pct ?? null,
        p_status: input.status ?? null,
        p_note: input.note ?? null,
      })) as Cell;
      const { projection } = await loadBoard(context, cell.board_id);
      return ok({ cell, board_achievement_pct: projection.achievement_pct });
    }),
  );

  server.registerTool(
    'get_stale_or_focus_goals',
    {
      title: '집중할 목표 찾기',
      description:
        'Suggest the goals that most need attention this week or month: overdue, due soon, never started or untouched for the timeframe. Returns up to limit goals (default 2) with the reason.',
      inputSchema: GetStaleOrFocusGoalsInputSchema.shape,
      annotations: { readOnlyHint: true },
    },
    run(
      'get_stale_or_focus_goals',
      'read',
      async (input: z.infer<typeof GetStaleOrFocusGoalsInputSchema>) => {
        const { bundle, projection, cellIdByGoal } = await loadBoard(context, input.board_id);
        // Only goals that are visible on the board can be suggested.
        const visible = new Set(projection.cells.flatMap((cell) => cell.goal?.id ?? []));
        const picked = pickFocusGoals(
          bundle.goal_nodes.filter((node) => visible.has(node.id)),
          bundle.last_activity,
          context.now(),
          input.timeframe,
          input.limit,
        );
        const titleOf = new Map(bundle.goal_nodes.map((node) => [node.id, node.title]));
        return ok({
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
        });
      },
    ),
  );

  server.registerTool(
    'create_contextual_reminder',
    {
      title: '맥락 리마인드 만들기',
      description:
        "Schedule a personal reminder for one goal. message is what the user will read; reason_context is why now, based on what you know about the user's situation; scheduled_for is an ISO 8601 time with offset.",
      inputSchema: CreateContextualReminderInputSchema.shape,
    },
    run(
      'create_contextual_reminder',
      'write',
      async (input: z.infer<typeof CreateContextualReminderInputSchema>) => {
        const reminder = await rpc('mcp_create_reminder', {
          p_user_id: auth.userId,
          p_board_id: input.board_id,
          p_cell_id: input.cell_id,
          p_message: input.message,
          p_reason_context: input.reason_context,
          p_scheduled_for: input.scheduled_for,
        });
        return ok({ reminder });
      },
    ),
  );
}
