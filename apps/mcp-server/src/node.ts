import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

type Handler = (request: Request) => Promise<Response>;

/** Throws when the address, the Host header or the method is not valid. */
export function toRequest(message: IncomingMessage, protocol = 'http'): Request {
  const host = message.headers.host ?? 'localhost';
  // Only a host name and port may stand before the path.
  if (/[\s/?#@\\]/.test(host)) throw new TypeError('invalid host');
  const url = `${protocol}://${host}${message.url ?? '/'}`;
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

/** Answers one Node request with the web-standard handler. Never throws. */
export async function respond(
  handler: Handler,
  message: IncomingMessage,
  response: ServerResponse,
  protocol?: string,
): Promise<void> {
  const fail = (status: number, code: string, text: string) => {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: { code, message: text } }));
  };
  let request: Request;
  try {
    request = toRequest(message, protocol);
  } catch {
    return fail(400, 'bad_request', 'The request address or Host header is not valid.');
  }
  try {
    const result = await handler(request);
    const body = Buffer.from(await result.arrayBuffer());
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(body);
  } catch {
    fail(500, 'internal_error', 'Try again shortly.');
  }
}

/** Wraps the web-standard handler in a Node HTTP server (local run and tests). */
export function createNodeServer(handler: Handler): Server {
  return createServer((message, response) => void respond(handler, message, response));
}
