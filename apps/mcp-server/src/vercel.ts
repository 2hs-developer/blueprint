import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAppFromEnv } from './config.js';
import { respond } from './node.js';

// Entry point for the Vercel function (bundled by scripts/build-vercel.mjs).
let app: ((request: Request) => Promise<Response>) | undefined;

export default async function handler(
  message: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await respond(
    async (request) => {
      app ??= createAppFromEnv();
      return app(request);
    },
    message,
    response,
    'https',
  );
}
