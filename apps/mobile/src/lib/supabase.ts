import 'react-native-url-polyfill/auto';
import { socialProviders } from '@blueprint/client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { isOnline, onOnlineChange } from './network';
import { secureStorage } from './storage';

interface Extra {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  agentServerUrl?: string;
  webUrl?: string;
  /** The new way to make a plan; decided when the app is built. */
  startFlow?: boolean;
  /** `kakao,google`; decided when the app is built, after they are set up in Supabase. */
  loginProviders?: string;
}

export const extra: Extra = (Constants.expoConfig?.extra ?? {}) as Extra;

/** The simple logins of this build, in the order of the screen. */
export const PROVIDERS = socialProviders(extra.loginProviders);

export const SESSION_KEY = 'bp-session';

const changeListeners = new Set<() => void>();

/** Called after something of the plan or the settings was saved, whichever screen did it. */
export function onDataSaved(listener: () => void) {
  changeListeners.add(listener);
  return () => void changeListeners.delete(listener);
}

/** `goal_last_progress_logs` only reads; answers to reminders are planned for already. */
const NOT_A_CHANGE = /\/rest\/v1\/(rpc\/(goal_last_progress_logs|create_mcp_token)|reminders)\b/;

const asGuest = (init?: RequestInit) =>
  new Headers(init?.headers).get('Authorization') === `Bearer ${extra.supabaseAnonKey}`;

/** A login is on this device, whether or not it still works. */
export const hasStoredSession = async () => (await secureStorage.getItem(SESSION_KEY)) !== null;

/**
 * After a failed renewal Supabase does not ask again for a minute, also when
 * the connection is back. Its own field, so nothing else happens if it moves.
 */
export function forgetFailedRefresh() {
  const auth = client?.auth as unknown as { lastRefreshFailure?: unknown } | undefined;
  if (auth) auth.lastRefreshFailure = null;
}
onOnlineChange(() => isOnline() && forgetFailedRefresh());

async function watchedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : 'url' in input ? input.url : input.href;
  // Without a renewed login Supabase asks as a guest, and gets empty lists:
  // for a member that would look as if every plan was gone.
  if (/\/(rest|functions)\/v1\//.test(url) && asGuest(init) && (await hasStoredSession())) {
    throw new TypeError('Network request failed');
  }
  const response = await fetch(input, init);
  const read = ['GET', 'HEAD'].includes(init?.method?.toUpperCase() ?? 'GET');
  if (!read && response.ok && url.includes('/rest/v1/') && !NOT_A_CHANGE.test(url)) {
    changeListeners.forEach((listener) => listener());
  }
  return response;
}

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
        global: { fetch: watchedFetch },
        auth: {
          storage: secureStorage,
          storageKey: SESSION_KEY,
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
