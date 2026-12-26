import { createClient } from '@supabase/supabase-js';

/**
 * The server's only door to the database: call one of the `mcp_*` SQL
 * functions (supabase/migrations/20261223000200_mcp_functions.sql).
 * Each takes the authenticated user's id, so scoping happens in the database.
 */
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** What callers see when the database fails in a way the SQL functions did not name. */
export const GENERIC_DATABASE_MESSAGE = 'The request could not be completed. Try again shortly.';

/**
 * A database error. Messages the SQL functions raise start with a stable code
 * (`board_not_found: ...`) and are safe to show. Anything else is raw
 * PostgreSQL text (table, constraint and column names): callers get a generic
 * message and the original stays in `detail` for the server log only.
 */
export class RpcError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(message: string) {
    const match = /^([a-z_]+): (.*)$/s.exec(message);
    super(match ? (match[2] as string) : GENERIC_DATABASE_MESSAGE);
    this.name = 'RpcError';
    this.code = match ? (match[1] as string) : 'database_error';
    if (!match) this.detail = message;
  }
}

export function createSupabaseRpc(url: string, serviceKey: string): Rpc {
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new RpcError(error.message);
    return data;
  };
}
