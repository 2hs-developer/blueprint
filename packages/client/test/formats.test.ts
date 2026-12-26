import type { BoardView, Cell, GoalNode, PlanFormat } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  createPlanFormatsApi,
  createPlanInFormat,
  PLAN_FORMATS,
  planFormatOf,
  projectBoard,
  projectDraft,
  VIEW_LABELS,
  type BoardDetail,
  type BoardsApi,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2027-01-01T00:00:00+00:00';
const view = (view_type: BoardView['view_type'], is_default = true): BoardView => ({
  id: uuid(700),
  board_id: uuid(1),
  user_id: uuid(900),
  view_type,
  title: 'v',
  is_default,
  config: {},
  created_at: NOW,
  updated_at: NOW,
});

function fake(result: { data?: unknown; error?: { message: string } | null }) {
  const calls: unknown[][] = [];
  const client = {
    rpc: async (...args: unknown[]) => {
      calls.push(args);
      return { data: null, error: null, ...result };
    },
  } as unknown as SupabaseClient;
  return { api: createPlanFormatsApi(client), calls };
}

const input = { title: '계획', year: 2027, core_goal: '핵심' };

describe('plan format labels', () => {
  it('offers three formats, 9칸 표 first', () => {
    expect(PLAN_FORMATS.map((item) => [item.format, item.name])).toEqual([
      ['mandalart', '9칸 표'],
      ['task_list', '할 일 목록'],
      ['mindmap', '마인드맵'],
    ]);
    expect(VIEW_LABELS.task_list.description).toBe('할 일을 쭉 읽어요');
  });
});

describe('plan formats api', () => {
  it('creates a board with the chosen format, 9칸 표 when left out', async () => {
    const { api, calls } = fake({ data: uuid(1) });
    expect(await api.createBoard(input, 'mindmap')).toBe(uuid(1));
    await api.createBoard(input);
    expect(calls.map((call) => (call[1] as { p_view_type?: string }).p_view_type)).toEqual([
      'mindmap',
      undefined,
    ]);
    expect(calls[0]).toEqual([
      'create_board',
      {
        p_title: '계획',
        p_year: 2027,
        p_core_goal: '핵심',
        p_sub_goals: [],
        p_view_type: 'mindmap',
      },
    ]);
  });

  it('switches and returns the new default view', async () => {
    const { api, calls } = fake({ data: view('task_list') });
    expect((await api.switchFormat(uuid(1), 'task_list')).view_type).toBe('task_list');
    expect(calls).toEqual([
      ['set_default_view', { p_board_id: uuid(1), p_view_type: 'task_list' }],
    ]);
  });

  it('refuses a format without screens before calling the server', async () => {
    const { api, calls } = fake({});
    await expect(api.switchFormat(uuid(1), 'okr' as PlanFormat)).rejects.toMatchObject({
      code: 'invalid_input',
      message: expect.stringContaining('계획표'),
    });
    expect(calls).toEqual([]);
  });

  it('turns server errors into plain messages', async () => {
    const codes = {
      'unsupported_view: x': 'invalid_input',
      'too_many_views: x': 'limit_reached',
      'board_not_found: x': 'not_found',
      'too_many_boards: x': 'too_many_boards',
      'Failed to fetch': 'offline',
    };
    for (const [message, code] of Object.entries(codes)) {
      const error = await fake({ error: { message } })
        .api.switchFormat(uuid(1), 'mindmap')
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({ code, message: expect.stringMatching(/요\.$/) });
    }
  });
});

describe('creating a plan in a format', () => {
  /** Like `create_board`: an id repeats its first answer, or refuses another request. */
  function server({ loseReplies = 0 } = {}) {
    const boards: { id: string; change: string; asked: string; format: string }[] = [];
    let lose = loseReplies;
    const client = {
      rpc: async (fn: string, args: Record<string, string>) => {
        if (fn === 'set_default_view') {
          boards.find((item) => item.id === args.p_board_id)!.format = args.p_view_type!;
          return { data: view(args.p_view_type as BoardView['view_type']), error: null };
        }
        const format = args.p_view_type ?? 'mandalart';
        const made = boards.find((item) => item.change === args.p_change_id);
        if (made && made.asked !== format) {
          return { data: null, error: { message: 'change_id_reused: x' } };
        }
        const board = made ?? {
          id: uuid(boards.length + 1),
          change: args.p_change_id!,
          asked: format,
          format,
        };
        if (!made) boards.push(board);
        if (lose > 0) {
          lose -= 1;
          return { data: null, error: { message: 'Failed to fetch' } };
        }
        return { data: board.id, error: null };
      },
    } as unknown as SupabaseClient;
    return { boards, create: createPlanInFormat({} as BoardsApi, createPlanFormatsApi(client)) };
  }
  const plan = { ...input, memo: null, change_id: uuid(50) };

  it('makes one board that opens in the chosen format', async () => {
    const { boards, create } = server();
    expect(await create(plan, 'mindmap')).toBe(uuid(1));
    expect(await create(plan, 'mindmap')).toBe(uuid(1));
    expect(boards).toMatchObject([{ format: 'mindmap' }]);
  });

  it('finds and switches the board when the format changed after a lost reply', async () => {
    const { boards, create } = server({ loseReplies: 1 });
    await expect(create(plan, 'mindmap')).rejects.toMatchObject({ code: 'offline' });
    expect(await create(plan, 'task_list')).toBe(uuid(1));
    // Once more, as after a text that was not saved.
    expect(await create(plan, 'task_list')).toBe(uuid(1));
    expect(boards).toMatchObject([{ asked: 'mindmap', format: 'task_list' }]);
  });

  it('passes on a refusal that has nothing to do with an earlier try', async () => {
    const { api } = fake({ error: { message: 'title_required: x' } });
    await expect(createPlanInFormat({} as BoardsApi, api)(plan)).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });
});

describe('laying out a plan', () => {
  const goal = (n: number, level: GoalNode['level'], parent: number | null) =>
    ({
      id: uuid(n),
      parent_goal_id: parent && uuid(parent),
      level,
      title: `목표 ${n}`,
      status: 'todo',
      progress_pct: 0,
      position_index: n,
    }) as GoalNode;
  const detail = {
    board: { period_start: null },
    views: [view('mindmap')],
    goals: [goal(10, 'core', null), goal(11, 'sub', 10), goal(12, 'sub', 10)],
    // The stored cells put goal 12 before goal 11.
    cells: [
      { goal_node_id: uuid(11), position_index: 8 },
      { goal_node_id: uuid(12), position_index: 0 },
    ] as Cell[],
  } as BoardDetail;

  it('uses the default view, any requested format, and the stored places', () => {
    expect(planFormatOf(detail)).toBe('mindmap');
    const map = projectBoard(detail, undefined, { openAreaId: uuid(11) });
    if (map.format !== 'mindmap') throw new Error(map.format);
    expect(map.projection.open_area?.goal.id).toBe(uuid(11));
    const list = projectBoard(detail, 'task_list');
    if (list.format !== 'task_list') throw new Error(list.format);
    expect(list.projection.areas.map((area) => area.goal.id)).toEqual([uuid(12), uuid(11)]);
  });

  it('falls back to 9칸 표 for no view or one without screens', () => {
    expect(planFormatOf({ views: [] })).toBe('mandalart');
    expect(planFormatOf({ views: [view('okr')] })).toBe('mandalart');
  });

  it('shows a draft in every format', () => {
    const draft = { core_goal: '핵심', sub_goals: [{ title: '영역', actions: ['하나'] }] };
    for (const { format } of PLAN_FORMATS) {
      const plan = projectDraft(draft, format);
      expect(plan.format).toBe(format);
      const area =
        plan.format === 'mandalart'
          ? plan.projection.areas[0]!.actions[0]!.goal
          : plan.projection.areas[0]!.actions[0]!.goal;
      expect(area?.title).toBe('하나');
    }
  });
});
