import { createClient } from '@supabase/supabase-js';

/**
 * The server's only door to the database: call one of the `mcp_*` SQL
 * functions (supabase/migrations/20261223000200_mcp_functions.sql).
 * Each takes the authenticated user's id, so scoping happens in the database.
 */
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** A database error with the stable code the SQL functions put in front. */
export class RpcError extends Error {
  readonly code: string;

  constructor(message: string) {
    const match = /^([a-z_]+): (.*)$/s.exec(message);
    super(match ? (match[2] as string) : message);
    this.name = 'RpcError';
    this.code = match ? (match[1] as string) : 'database_error';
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
