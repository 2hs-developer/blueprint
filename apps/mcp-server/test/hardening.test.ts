import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createBearerAuthenticator } from '../src/auth.js';
import { GENERIC_DATABASE_MESSAGE, RpcError, type Rpc } from '../src/rpc.js';
import { createHarness, OTHER_USER, type Harness } from './harness.js';

const BASE = 'http://blueprint.test/api/tools';

let h: Harness;
let token: string;

beforeAll(async () => {
  h = await createHarness();
  token = await h.issueToken(OTHER_USER);
});

const BOARD = '00000000-0000-4000-8000-0000000000aa';
const RAW =
  'insert or update on table "goal_nodes" violates foreign key constraint "goal_nodes_board_owner_fkey"';

const post = (
  app: (request: Request) => Promise<Response>,
  name: string,
  body: unknown,
  bearer = 'x',
) =>
  app(
    new Request(`${BASE}/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body),
    }),
  );

describe('database errors without a code', () => {
  it('keeps the raw PostgreSQL text out of RpcError.message', () => {
    const raw = new RpcError(RAW);
    expect(raw.code).toBe('database_error');
    expect(raw.message).toBe(GENERIC_DATABASE_MESSAGE);
    expect(raw.detail).toBe(RAW);
    const coded = new RpcError('board_not_found: no such board');
    expect(coded).toMatchObject({ code: 'board_not_found', message: 'no such board' });
    expect(coded.detail).toBeUndefined();
  });

  it('answers with a generic message and logs the detail on the server only', async () => {
    const logs: Record<string, unknown>[] = [];
    const failures: Record<string, unknown> = {
      list_boards: new RpcError(RAW),
      get_board: new TypeError("Cannot read properties of null (reading 'goal_nodes')"),
    };
    const rpc: Rpc = async (fn) => {
      throw failures[fn.replace('mcp_', '')];
    };
    const app = createApp({
      rpc,
      authenticate: async () => ({ userId: OTHER_USER, tokenId: 't', scopes: ['read', 'write'] }),
      log: (entry) => logs.push(entry),
    });

    const database = await post(app, 'list_boards', {});
    expect(database.status).toBe(500);
    const databaseText = await database.text();
    expect(JSON.parse(databaseText)).toEqual({
      error: { code: 'database_error', message: GENERIC_DATABASE_MESSAGE },
    });
    expect(databaseText).not.toContain('goal_nodes');

    const internal = await post(app, 'get_board', { board_id: BOARD });
    expect(internal.status).toBe(500);
    const internalText = await internal.text();
    expect(JSON.parse(internalText).error.code).toBe('internal_error');
    expect(internalText).not.toContain('goal_nodes');

    expect(logs).toEqual([
      { tool: 'list_boards', ok: false, code: 'database_error', via: 'rest', detail: RAW },
      {
        tool: 'get_board',
        ok: false,
        code: 'internal_error',
        via: 'rest',
        detail: "Cannot read properties of null (reading 'goal_nodes')",
      },
    ]);
  });
});

describe('bearer token format', () => {
  it('refuses values that cannot be a Blueprint token before any database call', async () => {
    const calls: string[] = [];
    const rpc: Rpc = async (fn) => {
      calls.push(fn);
      return null;
    };
    const authenticate = createBearerAuthenticator(rpc);
    const request = (token: string) =>
      new Request(BASE, { headers: { authorization: `Bearer ${token}` } });
    const hex = 'a'.repeat(64);
    for (const bad of [
      'nope',
      hex,
      `bp_${hex.slice(1)}`,
      `bp_${hex}a`,
      `bp_${'A'.repeat(64)}`,
      `bp_${'g'.repeat(64)}`,
      `BP_${hex}`,
      `bp_${hex}'--`,
    ]) {
      expect(await authenticate(request(bad)), bad).toBeNull();
    }
    expect(calls).toEqual([]);

    expect(await authenticate(request(`bp_${hex}`))).toBeNull();
    expect(calls).toEqual(['mcp_authenticate']);
  });

  it('still accepts the tokens the database issues', async () => {
    expect(token).toMatch(/^bp_[0-9a-f]{64}$/);
    const response = await h.app(
      new Request(BASE, { headers: { authorization: `Bearer ${token}` } }),
    );
    expect(response.status).toBe(200);
  });
});

describe('board limit through the tools', () => {
  it('tells the person in Korean when they have 50 boards', async () => {
    await h.db.query(
      `select app.create_board($1, 'b' || n, 2027, '핵심', '[]'::jsonb, 'user')
       from generate_series(1, 50) as n`,
      [OTHER_USER],
    );
    const response = await post(
      h.app,
      'create_board',
      { title: '하나 더', year: 2027, core_goal: '핵심' },
      token,
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('too_many_boards');
    expect(body.error.message).toContain('50개까지');
  });
});
