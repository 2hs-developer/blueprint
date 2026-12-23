import { MCP_TOOL_NAMES } from '@blueprint/shared-types';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { hashToken } from '../src/auth.js';
import { createHarness, DEMO_USER, OTHER_USER, type Harness } from './harness.js';

let h: Harness;
let demoToken: string;
let otherToken: string;
let demoMcp: Client;
let boardId: string;

const BASE = 'http://blueprint.test/api/tools';

async function rest(
  token: string | null,
  name: string,
  body?: unknown,
  init: { method?: string; rawBody?: string } = {},
) {
  const method = init.method ?? (name === '' ? 'GET' : 'POST');
  const response = await h.app(
    new Request(name === '' ? BASE : `${BASE}/${name}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: method === 'GET' ? undefined : (init.rawBody ?? JSON.stringify(body ?? {})),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await response.json()) as any;
  return { status: response.status, headers: response.headers, data };
}

beforeAll(async () => {
  h = await createHarness();
  demoToken = await h.issueToken(DEMO_USER);
  otherToken = await h.issueToken(OTHER_USER);
  demoMcp = await h.connect(demoToken);
  const { data } = await rest(demoToken, 'list_boards');
  boardId = data.boards.find((board: { title: string }) => board.title === '2027 나의 청사진').id;
});

describe('REST authentication and routing', () => {
  it('rejects every REST path without a valid Bearer token', async () => {
    for (const token of [null, 'bp_not-a-real-token']) {
      for (const name of ['', 'list_boards', 'create_board']) {
        const result = await rest(token, name);
        expect(result.status, `${token} ${name}`).toBe(401);
        expect(result.headers.get('www-authenticate')).toContain('Bearer');
        expect(result.data.error.code).toBe('unauthorized');
      }
    }
  });

  it('lists the seven tools with their input schemas', async () => {
    const { status, data } = await rest(demoToken, '');
    expect(status).toBe(200);
    expect(data.tools.map((tool: { name: string }) => tool.name)).toEqual([...MCP_TOOL_NAMES]);
    const upsert = data.tools.find((tool: { name: string }) => tool.name === 'upsert_cell');
    expect(upsert).toMatchObject({
      method: 'POST',
      path: '/api/tools/upsert_cell',
      scope: 'write',
    });
    expect(upsert.input_schema.properties).toHaveProperty('fields');
    expect(upsert.input_schema.required).toEqual(['board_id', 'fields']);
  });

  it('answers 404 for unknown tools, 405 for wrong methods, 400 for broken JSON', async () => {
    expect((await rest(demoToken, 'drop_everything')).data.error.code).toBe('tool_not_found');
    expect((await rest(demoToken, 'list_boards', undefined, { method: 'GET' })).status).toBe(405);
    expect((await rest(demoToken, '', undefined, { method: 'POST' })).status).toBe(405);
    const broken = await rest(demoToken, 'list_boards', undefined, { rawBody: '{not json' });
    expect(broken).toMatchObject({ status: 400, data: { error: { code: 'invalid_json' } } });
  });

  it('accepts an empty body for tools without required input', async () => {
    const result = await rest(demoToken, 'list_boards', undefined, { rawBody: '' });
    expect(result.status).toBe(200);
    expect(result.data.boards).toHaveLength(2);
  });
});

describe('REST runs the same logic as MCP', () => {
  it('returns the same payload as the MCP tool for reads', async () => {
    const cases: [string, Record<string, unknown>][] = [
      ['list_boards', {}],
      ['get_board', { board_id: boardId }],
      ['get_stale_or_focus_goals', { board_id: boardId, timeframe: 'week', limit: 3 }],
    ];
    for (const [name, args] of cases) {
      const viaRest = await rest(demoToken, name, args);
      const viaMcp = await h.call(demoMcp, name, args);
      expect(viaRest.status, name).toBe(200);
      expect(viaRest.data, name).toEqual(viaMcp.data);
    }
  });

  it('applies the same Zod validation and error codes', async () => {
    const cases: [string, Record<string, unknown>, number, string][] = [
      ['get_board', {}, 400, 'invalid_input'],
      ['get_board', { board_id: 'not-a-uuid' }, 400, 'invalid_input'],
      ['create_board', { title: '', year: 2027, core_goal: 'c' }, 400, 'invalid_input'],
      ['upsert_cell', { board_id: boardId, fields: { title: 'x' } }, 400, 'invalid_input'],
      ['update_progress', { cell_id: boardId }, 400, 'invalid_input'],
      ['update_progress', { cell_id: boardId, progress_pct: 101 }, 400, 'invalid_input'],
      ['get_stale_or_focus_goals', { board_id: boardId, timeframe: 'year' }, 400, 'invalid_input'],
      ['get_board', { board_id: DEMO_USER }, 404, 'board_not_found'],
    ];
    for (const [name, args, status, code] of cases) {
      const viaRest = await rest(demoToken, name, args);
      const viaMcp = await h.call(demoMcp, name, args);
      const label = `${name} ${JSON.stringify(args)}`;
      expect(viaRest.status, label).toBe(status);
      expect(viaRest.data.error.code, label).toBe(code);
      // The MCP SDK rejects some inputs itself before our handler; when ours runs, codes match.
      if (viaMcp.data?.error?.code) expect(viaMcp.data.error.code, label).toBe(code);
      expect(viaMcp.isError, label).toBe(true);
    }
  });

  it('writes through the same database functions (create, edit, progress, reminder)', async () => {
    const created = await rest(otherToken, 'create_board', {
      title: 'REST로 만든 보드',
      year: 2027,
      core_goal: '꾸준히 쓰기',
      sub_goals: [{ title: '블로그', actions: ['주 1회 글'] }],
    });
    expect(created).toMatchObject({ status: 200, data: { filled_cells: 3 } });
    const board = await rest(otherToken, 'get_board', { board_id: created.data.board_id });
    const sub = board.data.areas[0];

    const cell = await rest(otherToken, 'upsert_cell', {
      board_id: created.data.board_id,
      level: 'action',
      parent_id: sub.cell_id,
      position_index: 1,
      fields: { title: '초안 10개' },
    });
    expect(cell.data.cell).toMatchObject({ title: '초안 10개', updated_by: 'ai_mcp' });

    const progress = await rest(otherToken, 'update_progress', {
      cell_id: cell.data.cell.id,
      progress_pct: 50,
      note: '5개 씀',
    });
    expect(progress.data.cell).toMatchObject({ progress_pct: 50, status: 'in_progress' });
    const logs = await h.db.query(
      `select source, new_pct, delta_note from public.progress_logs where cell_id = $1`,
      [cell.data.cell.id],
    );
    expect(logs.rows).toEqual([{ source: 'mcp', new_pct: 50, delta_note: '5개 씀' }]);

    const locked = await rest(otherToken, 'update_progress', {
      cell_id: sub.cell_id,
      progress_pct: 10,
    });
    expect(locked).toMatchObject({
      status: 400,
      data: { error: { code: 'derived_progress_locked' } },
    });

    const reminder = await rest(otherToken, 'create_contextual_reminder', {
      board_id: created.data.board_id,
      cell_id: cell.data.cell.id,
      message: '이번 주 글 쓸 시간이에요',
      reason_context: '주말에 시간이 난다고 함',
      scheduled_for: '2027-03-20T10:00:00+09:00',
    });
    expect(reminder.data.reminder).toMatchObject({ user_id: OTHER_USER, status: 'pending' });
  });

  it('keeps users apart and enforces token scopes', async () => {
    const stolen = await rest(otherToken, 'get_board', { board_id: boardId });
    expect(stolen).toMatchObject({ status: 404, data: { error: { code: 'board_not_found' } } });
    const readOnly = await h.issueToken(DEMO_USER, ['read']);
    expect((await rest(readOnly, 'list_boards')).status).toBe(200);
    const refused = await rest(readOnly, 'create_board', {
      title: 't',
      year: 2027,
      core_goal: 'c',
    });
    expect(refused).toMatchObject({ status: 403, data: { error: { code: 'insufficient_scope' } } });
    await h.db.query(`delete from public.mcp_tokens where token_hash = $1`, [
      await hashToken(readOnly),
    ]);
    expect((await rest(readOnly, 'list_boards')).status).toBe(401);
  });

  it('logs the tool name, outcome and channel only', async () => {
    await rest(demoToken, 'get_board', { board_id: boardId });
    expect(h.logs.at(-1)).toEqual({ tool: 'get_board', ok: true, via: 'rest' });
    const text = JSON.stringify(h.logs);
    expect(text).not.toContain(demoToken);
    expect(text).not.toContain(boardId);
  });
});
