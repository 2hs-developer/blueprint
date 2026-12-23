import { createApp } from './app.js';
import { createSupabaseRpc } from './rpc.js';

/** Builds the app from environment variables. Throws a clear error if one is missing. */
export function createAppFromEnv(env: Record<string, string | undefined> = process.env) {
  const url = env.SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example).');
  }
  return createApp({ rpc: createSupabaseRpc(url, serviceKey) });
}
