import { MCP_TOOL_NAMES } from '@blueprint/shared-types';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import {
  createBearerAuthenticator,
  RateLimitError,
  type AuthContext,
  type Authenticator,
} from './auth.js';
import type { Rpc } from './rpc.js';
import { findTool, runTool, TOOLS, type ToolContext } from './tools.js';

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

const REST_PREFIX = '/api/tools';

/** HTTP status for a tool error code on the REST endpoint. */
function statusFor(code: string): number {
  if (code === 'insufficient_scope') return 403;
  if (code.endsWith('_not_found')) return 404;
  if (code === 'internal_error' || code === 'database_error') return 500;
  if (HOURLY_LIMITS.has(code)) return 429;
  return 400;
}

/** Limits that free up with time, unlike "50 boards". */
const HOURLY_LIMITS = new Set(['too_many_progress_updates', 'too_many_cell_updates']);

/** Seconds until an hourly limit is worth trying again. */
function retryAfter(code: string, now: string): number {
  // Cells are counted per clock hour, progress over the last 60 minutes.
  if (code !== 'too_many_cell_updates') return 3600;
  return 3600 - (Math.floor(Date.parse(now) / 1000) % 3600);
}

/** How many calls an MCP body carries: a batch is a JSON array. */
function countCalls(body: string): number {
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? Math.max(1, parsed.length) : 1;
  } catch {
    return 1; // The transport answers malformed JSON.
  }
}

/**
 * The whole server as one web-standard handler, so it runs the same way
 * under Node (src/node.ts), on a serverless platform and in tests.
 *
 *   GET  /health             liveness, no authentication
 *   POST /mcp                MCP over Streamable HTTP
 *   GET  /api/tools          REST: the seven tools with their input schemas
 *   POST /api/tools/<name>   REST: run one tool; the JSON body is its input
 *
 * Everything except /health needs `Authorization: Bearer <token>`. MCP and
 * REST run the same tool definitions (src/tools.ts): same validation, same
 * logic, same errors.
 *
 * Stateless: every request is bound to the caller's own user id. Limits are
 * counted in the database (20261226000900), so they hold across instances.
 */
export function createApp(options: AppOptions): (request: Request) => Promise<Response> {
  const authenticate = options.authenticate ?? createBearerAuthenticator(options.rpc);
  const now = options.now ?? (() => new Date().toISOString());
  const log = options.log ?? ((entry) => console.log(JSON.stringify({ at: now(), ...entry })));

  const unauthorized = () =>
    json(
      401,
      {
        error: {
          code: 'unauthorized',
          message: 'Send Authorization: Bearer <your Blueprint token>.',
        },
      },
      { 'www-authenticate': 'Bearer realm="blueprint"' },
    );

  async function signIn(request: Request, calls = 1): Promise<AuthContext | Response> {
    try {
      return (await authenticate(request, calls)) ?? unauthorized();
    } catch (error) {
      if (error instanceof RateLimitError) {
        const wait =
          error.retryAfter > 90 ? `${Math.ceil(error.retryAfter / 60)}분` : `${error.retryAfter}초`;
        return json(
          429,
          {
            error: {
              code: 'too_many_requests',
              message: `요청이 너무 많아요. ${wait} 뒤에 다시 시도해 주세요.`,
            },
          },
          { 'retry-after': String(error.retryAfter) },
        );
      }
      return json(503, { error: { code: 'auth_unavailable', message: 'Try again shortly.' } });
    }
  }

  async function handleMcp(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return json(
        405,
        { error: { code: 'method_not_allowed', message: 'Use POST.' } },
        { allow: 'POST' },
      );
    }
    const body = await request.text();
    const auth = await signIn(request, countCalls(body));
    if (auth instanceof Response) return auth;
    const context: ToolContext = { rpc: options.rpc, auth, now, log };

    const server = new McpServer({ name: 'blueprint', version: '0.1.0' });
    for (const tool of TOOLS) {
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputShape,
          annotations: { readOnlyHint: tool.scope === 'read' },
        },
        async (raw: unknown) => {
          const outcome = await runTool(tool, raw, context, 'mcp');
          if (outcome.ok) {
            return {
              content: [{ type: 'text' as const, text: JSON.stringify(outcome.data) }],
              structuredContent: outcome.data,
            };
          }
          const error = { error: { code: outcome.code, message: outcome.message } };
          return {
            isError: true,
            content: [{ type: 'text' as const, text: JSON.stringify(error) }],
          };
        },
      );
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(
      new Request(request.url, { method: 'POST', headers: request.headers, body }),
    );
  }

  async function handleRest(request: Request, pathname: string): Promise<Response> {
    const name = pathname.slice(REST_PREFIX.length).replace(/^\//, '');
    const expected = name === '' ? 'GET' : 'POST';
    if (request.method !== expected) {
      return json(
        405,
        { error: { code: 'method_not_allowed', message: `Use ${expected}.` } },
        { allow: expected },
      );
    }
    const auth = await signIn(request);
    if (auth instanceof Response) return auth;

    if (name === '') {
      return json(200, {
        tools: TOOLS.map((tool) => ({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          scope: tool.scope,
          method: 'POST',
          path: `${REST_PREFIX}/${tool.name}`,
          input_schema: z.toJSONSchema(z.object(tool.inputShape), { io: 'input' }),
        })),
      });
    }

    const tool = findTool(name);
    if (!tool) {
      return json(404, { error: { code: 'tool_not_found', message: `No tool named ${name}.` } });
    }
    let body: unknown = {};
    const text = await request.text();
    if (text.trim() !== '') {
      try {
        body = JSON.parse(text);
      } catch {
        return json(400, { error: { code: 'invalid_json', message: 'The body must be JSON.' } });
      }
    }
    const outcome = await runTool(tool, body, { rpc: options.rpc, auth, now, log }, 'rest');
    if (outcome.ok) return json(200, outcome.data);
    const status = statusFor(outcome.code);
    return json(
      status,
      { error: { code: outcome.code, message: outcome.message } },
      status === 429 ? { 'retry-after': String(retryAfter(outcome.code, now())) } : {},
    );
  }

  return async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/health' && request.method === 'GET') {
      return json(200, { status: 'ok', service: 'blueprint-mcp-server', tools: MCP_TOOL_NAMES });
    }
    if (pathname === '/mcp') return handleMcp(request);
    if (pathname === REST_PREFIX || pathname.startsWith(`${REST_PREFIX}/`)) {
      return handleRest(request, pathname);
    }
    return json(404, { error: { code: 'not_found', message: 'No such path.' } });
  };
}
