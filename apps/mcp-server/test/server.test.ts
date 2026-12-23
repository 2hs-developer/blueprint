import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppServer } from '../src/server.js';

const server = createAppServer();
let baseUrl = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe('mcp-server skeleton', () => {
  it('answers GET /health using the shared packages', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe('ok');
    expect(body.planned_tools).toHaveLength(7);
    expect(body.implemented_views).toEqual(['mandalart']);
    expect(body.mandalart_total_cells).toBe(73);
  });

  it('returns 404 for unknown paths', async () => {
    const response = await fetch(`${baseUrl}/mcp`);
    expect(response.status).toBe(404);
  });
});
