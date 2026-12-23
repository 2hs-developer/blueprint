import { createServer, type IncomingMessage, type Server } from 'node:http';

type Handler = (request: Request) => Promise<Response>;

export function toRequest(message: IncomingMessage, protocol = 'http'): Request {
  const url = `${protocol}://${message.headers.host ?? 'localhost'}${message.url ?? '/'}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else if (value !== undefined) headers.set(name, value);
  }
  const hasBody = message.method !== 'GET' && message.method !== 'HEAD';
  return new Request(url, {
    method: message.method,
    headers,
    body: hasBody ? (message as unknown as ReadableStream) : undefined,
    // Required by Node when a request body is a stream.
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit);
}

/** Wraps the web-standard handler in a Node HTTP server (local run and tests). */
export function createNodeServer(handler: Handler): Server {
  return createServer((message, response) => {
    void handler(toRequest(message))
      .then(async (result) => {
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(Buffer.from(await result.arrayBuffer()));
      })
      .catch(() => {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: 'internal_error' }));
      });
  });
}
