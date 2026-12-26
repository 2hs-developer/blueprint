import { createDatabase, DEMO_USER, OTHER_USER } from '@blueprint/supabase/testing';
import type { PGlite } from '@electric-sql/pglite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/app.js';
import { RpcError, type Rpc } from '../src/rpc.js';

export { DEMO_USER, OTHER_USER };

/** Calls the real SQL functions in an in-process PostgreSQL, as service_role would. */
export function createPgliteRpc(db: PGlite): Rpc {
  return async (fn, args) => {
    if (!/^mcp_[a-z_]+$/.test(fn)) throw new Error(`unexpected function: ${fn}`);
    const names = Object.keys(args);
    const values = names.map((name) => {
      const value = args[name];
      return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
    });
    const call = names.map((name, index) => `${name} => $${index + 1}`).join(', ');
    try {
      const result = await db.query<{ r: unknown }>(
        `select to_jsonb(public.${fn}(${call})) as r`,
        values,
      );
      return result.rows[0]?.r ?? null;
    } catch (error) {
      throw new RpcError(error instanceof Error ? error.message : String(error));
    }
  };
}

export interface Harness {
  db: PGlite;
  app: (request: Request) => Promise<Response>;
  logs: { tool: string; ok: boolean; code?: string; detail?: string; via: 'mcp' | 'rest' }[];
  issueToken(userId: string, scopes?: string[]): Promise<string>;
  connect(token: string): Promise<Client>;
  /** Calls a tool and returns its parsed JSON payload plus the error flag. */
  call(
    client: Client,
    name: string,
    args?: Record<string, unknown>,
    // Tool payloads differ per tool; tests assert on their shape.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<{ isError: boolean; data: any }>;
}

export const NOW = '2027-03-15T09:00:00+09:00';

export async function createHarness(): Promise<Harness> {
  const db = await createDatabase();
  const logs: Harness['logs'] = [];
  const app = createApp({
    rpc: createPgliteRpc(db),
    now: () => NOW,
    log: (entry) => logs.push(entry),
  });

  return {
    db,
    app,
    logs,
    async issueToken(userId, scopes = ['read', 'write']) {
      const result = await db.query<{ r: { token: string } }>(
        `select app.issue_mcp_token($1, 'test', $2::text[]) as r`,
        [userId, `{${scopes.join(',')}}`],
      );
      return result.rows[0]!.r.token;
    },
    async connect(token) {
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      const transport = new StreamableHTTPClientTransport(new URL('http://blueprint.test/mcp'), {
        fetch: (url, init) => app(new Request(url, init)),
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      });
      await client.connect(transport);
      return client;
    },
    async call(client, name, args = {}) {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as { type: string; text: string }[];
      const text = content[0]!.text;
      // The SDK itself rejects input that breaks the advertised shape, as plain text.
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        data = { sdk_error: text };
      }
      return { isError: result.isError === true, data };
    },
  };
}
