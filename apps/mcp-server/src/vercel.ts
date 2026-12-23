import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAppFromEnv } from './config.js';
import { toRequest } from './node.js';

// Entry point for the Vercel function (bundled by scripts/build-vercel.mjs).
let app: ((request: Request) => Promise<Response>) | undefined;

export default async function handler(
  message: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    app ??= createAppFromEnv();
    const result = await app(toRequest(message, 'https'));
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'internal_error' }));
  }
}
