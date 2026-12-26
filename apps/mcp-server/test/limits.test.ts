import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createNodeServer } from '../src/node.js';
import { createHarness, DEMO_USER, OTHER_USER, type Harness } from './harness.js';

let h: Harness;
let token: string;

beforeAll(async () => {
  h = await createHarness();
  token = await h.issueToken(OTHER_USER);
});
afterEach(async () => {
  await h.db.query('delete from app.mcp_usage');
});

const send = (path: string, method: string, body?: unknown, bearer = token) =>
  h.app(
    new Request(`http://blueprint.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
const ping = (id: number) => ({ jsonrpc: '2.0', id, method: 'ping' });
const used = async () =>
  (await h.db.query<{ n: number }>('select minute_used as n from app.mcp_usage')).rows[0]?.n;

describe('request limit', () => {
  it('answers 429 with Retry-After and Korean text, for REST and MCP alike', async () => {
    expect((await send('/api/tools', 'GET')).status).toBe(200);
    expect((await send('/mcp', 'POST', ping(1))).status).toBe(200);
    expect(await used()).toBe(2);
    await h.db.query('update app.mcp_usage set minute_used = 120');
    for (const response of [
      await send('/api/tools', 'GET'),
      await send('/api/tools/list_boards', 'POST', {}),
      await send('/mcp', 'POST', ping(1)),
    ]) {
      expect(response.status).toBe(429);
      const seconds = Number(response.headers.get('retry-after'));
      expect(seconds).toBeGreaterThanOrEqual(1);
      expect(seconds).toBeLessThanOrEqual(60);
      const { error } = (await response.json()) as { error: { code: string; message: string } };
      expect(error.code).toBe('too_many_requests');
      expect(error.message).toBe(`요청이 너무 많아요. ${seconds}초 뒤에 다시 시도해 주세요.`);
    }
    // Someone else is not affected.
    const other = await h.issueToken(DEMO_USER);
    expect((await send('/api/tools', 'GET', undefined, other)).status).toBe(200);
  });

  it('counts every call of a batch', async () => {
    const batch = await send('/mcp', 'POST', [ping(1), ping(2), ping(3)]);
    expect(batch.status).toBe(200);
    expect(await used()).toBe(3);
    const large = Array.from({ length: 118 }, (_, id) => ping(id));
    expect((await send('/mcp', 'POST', large)).status).toBe(429);
    expect(await used()).toBe(3);
  });

  it('still answers malformed JSON as such', async () => {
    const response = await h.app(
      new Request('http://blueprint.test/mcp', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: '{',
      }),
    );
    expect(response.status).toBe(400);
  });
});

describe('cell write limit', () => {
  it('says so in Korean on both channels, with 429 and Retry-After on REST', async () => {
    const board = await h.db.query<{ id: string }>(
      `select app.create_board($1, 'b', 2027, '핵심', '[]'::jsonb, 'user') as id`,
      [OTHER_USER],
    );
    const board_id = board.rows[0]!.id;
    const core = await h.db.query<{ id: string }>(
      `select id from public.cells where board_id = $1`,
      [board_id],
    );
    const input = { board_id, cell_id: core.rows[0]!.id, fields: { title: '새 핵심' } };
    const first = await send('/api/tools/upsert_cell', 'POST', input);
    expect(first.status, await first.clone().text()).toBe(200);
    await h.db.query('update app.mcp_usage set cells_used = 600');

    const rest = await send('/api/tools/upsert_cell', 'POST', input);
    expect(rest.status).toBe(429);
    // The harness clock stands at a full hour.
    expect(rest.headers.get('retry-after')).toBe('3600');
    const client = await h.connect(token);
    const mcp = await h.call(client, 'upsert_cell', input);
    expect(mcp.isError).toBe(true);
    expect(mcp.data.error.code).toBe('too_many_cell_updates');
    expect(mcp.data.error.message).toContain('600개까지');
    expect(((await rest.json()) as typeof mcp.data).error).toEqual(mcp.data.error);
  });
});

describe('Node server', () => {
  it('answers 400 to a malformed Host header and keeps running', async () => {
    const server = createNodeServer(h.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const status = (host: string) =>
      new Promise<number>((resolve, reject) => {
        httpRequest({ host: '127.0.0.1', port, path: '/health', headers: { host } }, (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        })
          .on('error', reject)
          .end();
      });
    try {
      for (const host of ['a b', 'x:port', '[', 'x/y', 'x@y', 'x?y']) {
        expect(await status(host), host).toBe(400);
      }
      expect(await status('blueprint.test:8787')).toBe(200);
    } finally {
      server.close();
    }
  });
});
