import { createServer, type Server } from 'node:http';
import { createDefaultViewRegistry } from '@blueprint/core';
import { MANDALART_TOTAL_CELLS, MCP_TOOL_NAMES } from '@blueprint/shared-types';

export interface HealthPayload {
  status: 'ok';
  service: 'blueprint-mcp-server';
  /** Tools this server will expose once issue #3 lands. */
  planned_tools: readonly string[];
  implemented_views: string[];
  mandalart_total_cells: number;
}

export function healthPayload(): HealthPayload {
  return {
    status: 'ok',
    service: 'blueprint-mcp-server',
    planned_tools: MCP_TOOL_NAMES,
    implemented_views: createDefaultViewRegistry().implemented(),
    mandalart_total_cells: MANDALART_TOTAL_CELLS,
  };
}

/**
 * Skeleton HTTP server. Issue #3 adds the Streamable HTTP MCP endpoint
 * (`/mcp`), bearer token auth and the seven tools.
 */
export function createAppServer(): Server {
  return createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(healthPayload()));
      return;
    }
    response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'not_found' }));
  });
}
