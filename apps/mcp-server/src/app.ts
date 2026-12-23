import { MCP_TOOL_NAMES } from '@blueprint/shared-types';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createBearerAuthenticator, type Authenticator } from './auth.js';
import type { Rpc } from './rpc.js';
import { registerTools, type ToolContext } from './tools.js';

export interface AppOptions {
  rpc: Rpc;
  /** Defaults to Bearer tokens checked against `mcp_tokens`. */
  authenticate?: Authenticator;
  now?: () => string;
  log?: ToolContext['log'];
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

/**
 * The whole server as one web-standard handler, so it runs the same way
 * under Node (src/node.ts), on a serverless platform and in tests.
 *
 *   GET  /health  liveness, no authentication
 *   POST /mcp     MCP over Streamable HTTP, Bearer token required
 *
 * Stateless: every request gets a fresh MCP server bound to the caller, so
 * one user's tools can never run with another user's id.
 */
export function createApp(options: AppOptions): (request: Request) => Promise<Response> {
  const authenticate = options.authenticate ?? createBearerAuthenticator(options.rpc);
  const now = options.now ?? (() => new Date().toISOString());
  const log = options.log ?? ((entry) => console.log(JSON.stringify({ at: now(), ...entry })));

  return async (request) => {
    const { pathname } = new URL(request.url);

    if (pathname === '/health' && request.method === 'GET') {
      return json(200, { status: 'ok', service: 'blueprint-mcp-server', tools: MCP_TOOL_NAMES });
    }

    if (pathname !== '/mcp') return json(404, { error: 'not_found' });

    if (request.method !== 'POST') {
      return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
    }

    let auth;
    try {
      auth = await authenticate(request);
    } catch {
      return json(503, { error: 'auth_unavailable' });
    }
    if (!auth) {
      return json(
        401,
        { error: 'unauthorized', message: 'Send Authorization: Bearer <your Blueprint token>.' },
        { 'www-authenticate': 'Bearer realm="blueprint-mcp"' },
      );
    }

    const server = new McpServer({ name: 'blueprint', version: '0.1.0' });
    registerTools(server, { rpc: options.rpc, auth, now, log });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(request);
  };
}
