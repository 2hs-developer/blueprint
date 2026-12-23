import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { secureStorage } from './storage';

interface Extra {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  agentServerUrl?: string;
  webUrl?: string;
}

export const extra: Extra = (Constants.expoConfig?.extra ?? {}) as Extra;

let client: SupabaseClient | null | undefined;

/**
 * The app's Supabase client (anon key + the user's session). The session is
 * kept in the device's secure storage. Returns null when not configured.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const { supabaseUrl: url, supabaseAnonKey: key } = extra;
  const configured = !!url && !!key && !url.includes('your-project-ref');
  client = configured
    ? createClient(url, key, {
        auth: {
          storage: secureStorage,
          storageKey: 'bp-session',
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;
  return client;
}

/** Where links in account emails should land, when the web app has an address. */
export function webLink(path: string): string | undefined {
  const base = extra.webUrl?.replace(/\/+$/, '');
  return base ? `${base}${path}` : undefined;
}
