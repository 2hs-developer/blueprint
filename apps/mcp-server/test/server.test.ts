import { MCP_TOOL_NAMES } from '@blueprint/shared-types';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { hashToken } from '../src/auth.js';
import { createHarness, DEMO_USER, OTHER_USER, type Harness } from './harness.js';

let h: Harness;
let demo: Client;
let other: Client;
let demoToken: string;
let boardId: string;

const post = (
  token: string | null,
  body: unknown = { jsonrpc: '2.0', id: 1, method: 'tools/list' },
) =>
  h.app(
    new Request('http://blueprint.test/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );

beforeAll(async () => {
  h = await createHarness();
  demoToken = await h.issueToken(DEMO_USER);
  demo = await h.connect(demoToken);
  other = await h.connect(await h.issueToken(OTHER_USER));
  const { data } = await h.call(demo, 'list_boards');
  boardId = data.boards.find((board: { title: string }) => board.title === '2027 나의 청사진').id;
});

describe('http and authentication', () => {
  it('answers GET /health without a token', async () => {
    const response = await h.app(new Request('http://blueprint.test/health'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', tools: [...MCP_TOOL_NAMES] });
  });

  it('rejects requests without a valid token with 401', async () => {
    for (const token of [null, 'bp_not-a-real-token', '']) {
      const response = await post(token);
      expect(response.status).toBe(401);
      expect(response.headers.get('www-authenticate')).toContain('Bearer');
    }
    const basic = await h.app(
      new Request('http://blueprint.test/mcp', {
        method: 'POST',
        headers: { authorization: `Basic ${demoToken}` },
        body: '{}',
      }),
    );
    expect(basic.status).toBe(401);
  });

  it('answers 404 and 405 for other paths and methods', async () => {
    expect((await h.app(new Request('http://blueprint.test/nope'))).status).toBe(404);
    expect((await h.app(new Request('http://blueprint.test/mcp'))).status).toBe(405);
  });

  it('stores only the hash of a token and records its use', async () => {
    const rows = await h.db.query<{ token_hash: string; last_used_at: string | null }>(
      `select token_hash, last_used_at from public.mcp_tokens where user_id = $1`,
      [DEMO_USER],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]!.token_hash).toBe(await hashToken(demoToken));
    expect(rows.rows[0]!.token_hash).not.toContain(demoToken);
    expect(rows.rows[0]!.last_used_at).not.toBeNull();
    expect(demoToken).toMatch(/^bp_[0-9a-f]{64}$/);
  });

  it('lists exactly the seven tools after initialize', async () => {
    const { tools } = await demo.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  it('logs tool names and outcomes only', async () => {
    await h.call(demo, 'list_boards');
    const text = JSON.stringify(h.logs);
    expect(h.logs.at(-1)).toEqual({ tool: 'list_boards', ok: true, via: 'mcp' });
    expect(text).not.toContain(demoToken);
    expect(text).not.toContain(DEMO_USER);
  });
});

describe('read tools', () => {
  it('list_boards returns the caller’s boards with achievement', async () => {
    const { data } = await h.call(demo, 'list_boards');
    expect(data.boards.map((board: { title: string }) => board.title).sort()).toEqual([
      '2027 나의 청사진',
      '2027 사이드 프로젝트',
    ]);
    const full = data.boards.find((board: { id: string }) => board.id === boardId);
    expect(full).toMatchObject({
      year: 2027,
      filled_cells: 73,
      core_goal: '균형 잡힌 2027년 만들기',
    });
    expect(full.achievement_pct).toBeGreaterThan(0);
    expect((await h.call(other, 'list_boards')).data.boards).toEqual([]);
  });

  it('list_boards hides archived boards unless asked', async () => {
    const created = await h.call(other, 'create_board', {
      title: '보관할 보드',
      year: 2026,
      core_goal: 'c',
    });
    await h.db.query(`update public.boards set is_archived = true where id = $1`, [
      created.data.board_id,
    ]);
    expect((await h.call(other, 'list_boards')).data.boards).toEqual([]);
    const all = await h.call(other, 'list_boards', { include_archived: true });
    expect(all.data.boards).toMatchObject([{ title: '보관할 보드', is_archived: true }]);
  });

  it('get_board returns the core goal, 8 areas and their actions', async () => {
    const { data } = await h.call(demo, 'get_board', { board_id: boardId });
    expect(data.board).toMatchObject({ filled_cells: 73, total_cells: 73 });
    expect(data.core).toMatchObject({
      level: 'core',
      position_index: 4,
      progress_is_calculated: true,
    });
    expect(data.core.progress_pct).toBe(data.board.achievement_pct);
    expect(data.areas).toHaveLength(8);
    expect(data.areas[0]).toMatchObject({ title: '건강', progress_pct: 100, status: 'done' });
    expect(data.areas.every((area: { actions: unknown[] }) => area.actions.length === 8)).toBe(
      true,
    );
    expect(data.free_sub_goal_positions).toEqual([]);
  });

  it('get_board with sub_goal_id returns one 3x3 area', async () => {
    const whole = await h.call(demo, 'get_board', { board_id: boardId });
    const area = whole.data.areas[3];
    const { data } = await h.call(demo, 'get_board', {
      board_id: boardId,
      sub_goal_id: area.cell_id,
    });
    expect(data.areas).toHaveLength(1);
    expect(data.areas[0]).toEqual(area);
    const wrong = await h.call(demo, 'get_board', {
      board_id: boardId,
      sub_goal_id: area.actions[0].cell_id,
    });
    expect(wrong).toMatchObject({ isError: true, data: { error: { code: 'cell_not_found' } } });
  });

  it('get_board lists free positions on a partly filled board', async () => {
    const boards = (await h.call(demo, 'list_boards')).data.boards;
    const side = boards.find((board: { title: string }) => board.title === '2027 사이드 프로젝트');
    const { data } = await h.call(demo, 'get_board', { board_id: side.id });
    expect(data.areas.map((area: { title: string }) => area.title)).toEqual([
      '기획',
      '개발',
      '출시 준비',
    ]);
    expect(data.free_sub_goal_positions).toEqual([3, 5, 6, 7, 8]);
    expect(data.areas[0].free_action_positions).toEqual([3, 5, 6, 7, 8]);
    expect(data.areas[2]).toMatchObject({ progress_pct: 20, progress_is_calculated: false });
  });

  it('get_stale_or_focus_goals suggests unfinished goals with a reason', async () => {
    const { data } = await h.call(demo, 'get_stale_or_focus_goals', {
      board_id: boardId,
      timeframe: 'week',
    });
    expect(data.goals).toHaveLength(2);
    for (const goal of data.goals) {
      expect(goal.level).toBe('action');
      expect(goal.status).not.toBe('done');
      expect(goal.cell_id).toBeTruthy();
      expect(goal.area).toBeTruthy();
      expect(['overdue', 'due_soon', 'no_activity', 'stale', 'in_progress']).toContain(goal.reason);
    }
    // Untouched goals come before the ones updated when the seed ran.
    expect(data.goals[0].reason).toBe('no_activity');
    const five = await h.call(demo, 'get_stale_or_focus_goals', {
      board_id: boardId,
      timeframe: 'month',
      limit: 5,
    });
    expect(five.data.goals).toHaveLength(5);
  });
});

describe('write tools', () => {
  let newBoard: string;
  let subCell: string;

  it('create_board drafts core, sub goals and actions in one call', async () => {
    const { data, isError } = await h.call(other, 'create_board', {
      title: 'AI가 만든 보드',
      year: 2027,
      core_goal: '체력 기르기',
      sub_goals: [{ title: '달리기', actions: ['주 3회', '10km 대회'] }, { title: '수면' }],
    });
    expect(isError).toBe(false);
    expect(data.filled_cells).toBe(5);
    newBoard = data.board_id;
    const board = await h.call(other, 'get_board', { board_id: newBoard });
    expect(board.data.areas.map((area: { title: string }) => area.title)).toEqual([
      '달리기',
      '수면',
    ]);
    subCell = board.data.areas[1].cell_id;
    const authors = await h.db.query<{ updated_by: string }>(
      `select distinct updated_by from public.goal_nodes where board_id = $1`,
      [newBoard],
    );
    expect(authors.rows).toEqual([{ updated_by: 'ai_mcp' }]);
  });

  it('upsert_cell creates by position and edits by id, marked as ai_mcp', async () => {
    const created = await h.call(other, 'upsert_cell', {
      board_id: newBoard,
      level: 'action',
      parent_id: subCell,
      position_index: 5,
      fields: { title: '밤 11시 취침', target_date: '2027-06-30' },
    });
    expect(created.isError).toBe(false);
    expect(created.data.cell).toMatchObject({
      level: 'action',
      position_index: 5,
      parent_cell_id: subCell,
      title: '밤 11시 취침',
      target_date: '2027-06-30',
      updated_by: 'ai_mcp',
    });
    const edited = await h.call(other, 'upsert_cell', {
      board_id: newBoard,
      cell_id: created.data.cell.id,
      fields: { memo: '평일만' },
    });
    expect(edited.data.cell).toMatchObject({
      id: created.data.cell.id,
      title: '밤 11시 취침',
      memo: '평일만',
    });
  });

  it('upsert_cell reports invalid input as a structured error', async () => {
    const center = await h.call(other, 'upsert_cell', {
      board_id: newBoard,
      level: 'action',
      parent_id: subCell,
      position_index: 4,
      fields: { title: 'x' },
    });
    expect(center).toMatchObject({ isError: true, data: { error: { code: 'invalid_input' } } });
    const noAddress = await h.call(other, 'upsert_cell', {
      board_id: newBoard,
      fields: { title: 'x' },
    });
    expect(noAddress).toMatchObject({ isError: true, data: { error: { code: 'invalid_input' } } });
    const wrongParent = await h.call(other, 'upsert_cell', {
      board_id: newBoard,
      level: 'sub',
      parent_id: subCell,
      position_index: 0,
      fields: { title: 'x' },
    });
    expect(wrongParent).toMatchObject({
      isError: true,
      data: { error: { code: 'invalid_parent' } },
    });
  });

  it('update_progress writes the cell, a log with source mcp, and recalculates the board', async () => {
    const board = await h.call(other, 'get_board', { board_id: newBoard });
    const action = board.data.areas[0].actions[0];
    const { data, isError } = await h.call(other, 'update_progress', {
      cell_id: action.cell_id,
      progress_pct: 100,
      note: '오늘 5km 달림',
    });
    expect(isError).toBe(false);
    expect(data.cell).toMatchObject({ status: 'done', progress_pct: 100, updated_by: 'ai_mcp' });
    // 달리기: 100 / 8 = 12.5 -> 13. Board: 12.5 / 8 = 1.56 -> 2.
    expect(data.board_achievement_pct).toBe(2);
    const logs = await h.db.query(
      `select source, previous_pct, new_pct, delta_note from public.progress_logs where cell_id = $1`,
      [action.cell_id],
    );
    expect(logs.rows).toEqual([
      { source: 'mcp', previous_pct: 0, new_pct: 100, delta_note: '오늘 5km 달림' },
    ]);
    const after = await h.call(other, 'get_board', { board_id: newBoard });
    expect(after.data.areas[0]).toMatchObject({ progress_pct: 13, progress_is_calculated: true });
  });

  it('update_progress refuses calculated goals and explains why', async () => {
    const board = await h.call(other, 'get_board', { board_id: newBoard });
    const refused = await h.call(other, 'update_progress', {
      cell_id: board.data.areas[0].cell_id,
      progress_pct: 50,
    });
    expect(refused.isError).toBe(true);
    expect(refused.data.error.code).toBe('derived_progress_locked');
    expect(refused.data.error.message).toMatch(/calculated/);
    const empty = await h.call(other, 'update_progress', { cell_id: board.data.areas[0].cell_id });
    expect(empty.data.error.code).toBe('invalid_input');
  });

  it('create_contextual_reminder stores a pending contextual reminder', async () => {
    const board = await h.call(other, 'get_board', { board_id: newBoard });
    const action = board.data.areas[0].actions[1];
    const { data, isError } = await h.call(other, 'create_contextual_reminder', {
      board_id: newBoard,
      cell_id: action.cell_id,
      message: '대회 접수가 이번 주까지예요',
      reason_context: '사용자가 4월 대회를 목표로 한다고 말함',
      scheduled_for: '2027-03-18T08:00:00+09:00',
    });
    expect(isError).toBe(false);
    expect(data.reminder).toMatchObject({
      user_id: OTHER_USER,
      cell_id: action.cell_id,
      cadence: 'contextual',
      status: 'pending',
    });
    expect(data.reminder.goal_node_id).toBeTruthy();
  });
});

describe('a plan with a start day', () => {
  /** Two areas with one item each, plus an area below the board. */
  async function startPlan(): Promise<string> {
    const { data } = await h.call(other, 'create_board', {
      title: '시작한 계획',
      year: 2027,
      core_goal: '몸을 챙기기',
      sub_goals: [
        { title: '몸', actions: ['걷기'] },
        { title: '여행', actions: ['여권 만들기'] },
      ],
    });
    await h.db.query(`update public.boards set period_start = '2027-01-01' where id = $1`, [
      data.board_id,
    ]);
    await h.db.query(
      `update public.goal_nodes set stage = case title when '걷기' then 'doing' else 'later' end
       where board_id = $1 and level = 'action'`,
      [data.board_id],
    );
    return data.board_id;
  }

  it('reports the percentages the database stores', async () => {
    const board_id = await startPlan();
    const before = await h.call(other, 'get_board', { board_id });
    const [walk] = before.data.areas[0].actions;
    const answer = await h.call(other, 'update_progress', {
      cell_id: walk.cell_id,
      status: 'done',
    });
    // One of two items, not one of 64 squares.
    expect(answer.data.board_achievement_pct).toBe(50);
    const { data } = await h.call(other, 'get_board', { board_id });
    expect(data.board.achievement_pct).toBe(50);
    const boards = (await h.call(other, 'list_boards')).data.boards;
    expect(JSON.stringify(boards.find((b: { id: string }) => b.id === board_id))).toContain('50');
    const stored = await h.db.query<{ title: string; progress_pct: number }>(
      'select title, progress_pct from public.goal_nodes where board_id = $1',
      [board_id],
    );
    const shown = [data.core, ...data.areas, ...data.areas.flatMap((a: any) => a.actions)]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(shown.map(({ title, progress_pct }) => ({ title, progress_pct }))).toEqual(
      expect.arrayContaining(stored.rows),
    );
    expect(data).not.toHaveProperty('more_areas');
  });

  it('does not suggest what was put off for later', async () => {
    const board_id = await startPlan();
    const { data } = await h.call(other, 'get_stale_or_focus_goals', {
      board_id,
      timeframe: 'week',
      limit: 5,
    });
    expect(data.goals.map((goal: { title: string }) => goal.title)).toEqual(['걷기']);
  });

  it('names areas below the board, which have no cell', async () => {
    const board_id = await startPlan();
    await h.db.query(
      `with area as (
         insert into public.goal_nodes (user_id, board_id, parent_goal_id, level, title, position_index)
         select user_id, board_id, id, 'sub', '직접 적은 일', 100 from public.goal_nodes
         where board_id = $1 and level = 'core'
         returning id, user_id, board_id
       )
       insert into public.goal_nodes
         (user_id, board_id, parent_goal_id, level, title, position_index, status, progress_pct)
       select user_id, board_id, id, 'action', '이사하기', 0, 'done', 100 from area`,
      [board_id],
    );
    const { data } = await h.call(other, 'get_board', { board_id });
    expect(data.free_sub_goal_positions).toHaveLength(6);
    expect(data.more_areas).toEqual([
      {
        title: '직접 적은 일',
        progress_pct: 100,
        actions: [{ title: '이사하기', status: 'done', progress_pct: 100, target_date: null }],
      },
    ]);
    expect(data.board.achievement_pct).toBe(33);
  });

  it('suggests items below the board, with cell_id null', async () => {
    const board_id = await startPlan();
    await h.db.query(
      `with area as (
         insert into public.goal_nodes (user_id, board_id, parent_goal_id, level, title, position_index)
         select user_id, board_id, id, 'sub', '직접 적은 일', 100 from public.goal_nodes
         where board_id = $1 and level = 'core'
         returning id, user_id, board_id
       )
       insert into public.goal_nodes
         (user_id, board_id, parent_goal_id, level, title, position_index, stage)
       select a.user_id, a.board_id, a.id, 'action', t.title, t.n, t.stage
       from area a, (values ('이사하기', 0, 'doing'), ('나중 일', 1, 'later')) as t (title, n, stage)`,
      [board_id],
    );
    const { data } = await h.call(other, 'get_stale_or_focus_goals', {
      board_id,
      timeframe: 'week',
      limit: 5,
    });
    const goals = data.goals as { title: string; cell_id: string | null; area: string }[];
    expect(goals.map((goal) => goal.title).sort()).toEqual(['걷기', '이사하기']);
    expect(goals.find((goal) => goal.title === '이사하기')).toMatchObject({
      cell_id: null,
      area: '직접 적은 일',
    });
    expect(goals.find((goal) => goal.title === '걷기')!.cell_id).not.toBeNull();
  });
});

describe('isolation and scopes', () => {
  it('one user’s token cannot read or change another user’s board', async () => {
    const mine = await h.call(demo, 'get_board', { board_id: boardId });
    const action = mine.data.areas[1].actions[0];
    const attempts: [string, Record<string, unknown>][] = [
      ['get_board', { board_id: boardId }],
      ['get_stale_or_focus_goals', { board_id: boardId, timeframe: 'week' }],
      ['upsert_cell', { board_id: boardId, cell_id: action.cell_id, fields: { title: 'hacked' } }],
      ['update_progress', { cell_id: action.cell_id, progress_pct: 1 }],
      [
        'create_contextual_reminder',
        {
          board_id: boardId,
          cell_id: action.cell_id,
          message: 'm',
          reason_context: 'r',
          scheduled_for: '2027-03-18T08:00:00+09:00',
        },
      ],
    ];
    for (const [tool, args] of attempts) {
      const result = await h.call(other, tool, args);
      expect(result.isError, tool).toBe(true);
      expect(result.data.error.code, tool).toMatch(/board_not_found|cell_not_found/);
    }
    const unchanged = await h.call(demo, 'get_board', { board_id: boardId });
    expect(unchanged.data).toEqual(mine.data);
  });

  it('a read-only token cannot use the write tools', async () => {
    const readOnly = await h.connect(await h.issueToken(DEMO_USER, ['read']));
    expect((await h.call(readOnly, 'list_boards')).isError).toBe(false);
    const refused = await h.call(readOnly, 'create_board', {
      title: 't',
      year: 2027,
      core_goal: 'c',
    });
    expect(refused).toMatchObject({
      isError: true,
      data: { error: { code: 'insufficient_scope' } },
    });
  });

  it('a deleted token stops working at once', async () => {
    const token = await h.issueToken(OTHER_USER);
    expect((await post(token)).status).toBe(200);
    await h.db.query(`delete from public.mcp_tokens where token_hash = $1`, [
      await hashToken(token),
    ]);
    expect((await post(token)).status).toBe(401);
  });
});
