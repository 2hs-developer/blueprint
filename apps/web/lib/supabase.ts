import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null | undefined;

/**
 * The browser Supabase client (anon key + the user's session in cookies).
 * Returns null when the project address or key is not configured.
 * Row level security in the database decides what the user may read.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const configured = !!url && !!key && !url.includes('your-project-ref');
  client = configured ? createBrowserClient(url, key) : null;
  return client;
}
