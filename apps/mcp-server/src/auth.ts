import { RpcError, type Rpc } from './rpc.js';

export type McpScope = 'read' | 'write';

export interface AuthContext {
  userId: string;
  tokenId: string;
  scopes: McpScope[];
}

/** SHA-256 of the token as lowercase hex — the only form the database stores. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header.trim()) : null;
  return match ? (match[1] as string) : null;
}

/** `bp_` + 64 lowercase hex characters, as app.issue_mcp_token() makes them. */
const TOKEN_FORMAT = /^bp_[0-9a-f]{64}$/;

/** The user sent more requests than allowed; try again in `retryAfter` seconds. */
export class RateLimitError extends Error {
  constructor(readonly retryAfter: number) {
    super('too_many_requests');
    this.name = 'RateLimitError';
  }
}

/**
 * Turns a request into the user it acts for, or null when it has no valid
 * token. `calls` is how many calls the request carries (an MCP batch); they
 * count towards the user's limit. Throws `RateLimitError` when it is used up.
 */
export type Authenticator = (request: Request, calls?: number) => Promise<AuthContext | null>;

/**
 * Bearer token authentication against `mcp_tokens`. Kept behind the
 * `Authenticator` type so OAuth can be added next to it later.
 */
export function createBearerAuthenticator(rpc: Rpc): Authenticator {
  return async (request, calls = 1) => {
    const token = bearerToken(request);
    // Anything else cannot be a token of ours: answer without touching the database.
    if (!token || !TOKEN_FORMAT.test(token)) return null;
    const result = (await rpc('mcp_authenticate', {
      p_token_hash: await hashToken(token),
      ...(calls > 1 ? { p_calls: calls } : {}),
    })) as {
      token_id: string;
      user_id: string;
      scopes: McpScope[];
      retry_after?: number | null;
    } | null;
    if (!result) return null;
    if (result.retry_after) throw new RateLimitError(result.retry_after);
    return { userId: result.user_id, tokenId: result.token_id, scopes: result.scopes };
  };
}

export function requireScope(auth: AuthContext, scope: McpScope): void {
  if (!auth.scopes.includes(scope)) {
    throw new RpcError(`insufficient_scope: this token does not have the ${scope} scope`);
  }
}
