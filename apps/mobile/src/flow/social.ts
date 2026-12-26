import {
  TERMS_VERSION,
  agreedAtSignUp,
  createAccountApi,
  createStartApi,
  readSocialReturn,
  socialLogin,
  toAppError,
  type LeavingWords,
  type SocialProblem,
  type SocialProvider,
  type StartViewer,
} from '@blueprint/client';
import { isCurrentTerms } from '@blueprint/shared-types';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

// Simple login in the app (issue #13): the browser of the phone opens over the
// app, and the company sends the person back by the address of the app.
// Nothing here is about a phone; `src/lib/social.ts` brings the browser.

/** What the app must still know when Android closed it behind the browser. */
export interface Trip {
  provider: SocialProvider;
  step: 'join' | 'login';
  words: LeavingWords;
  at: number;
}

/**
 * Signed in at the company, but not in the app yet: a new person agrees first
 * (S-start-06). Until then the app has a guest, and going back needs no logout.
 */
export interface Arrived {
  provider: SocialProvider;
  viewer: NonNullable<StartViewer>;
  metadata: Record<string, unknown>;
  session: Pick<Session, 'access_token' | 'refresh_token'>;
  /** Asks as this person. */
  client: SupabaseClient;
}

export type Went = { arrived: Arrived } | { problem: SocialProblem };

const TRIP_KEY = 'blueprint.trip';
const KEEP_MS = 30 * 60_000;
/** On Android the app can be in front a moment before the address comes. */
const LATE_MS = 1_500;

export interface SocialDeps {
  /** A client of its own with PKCE, so that the login of the app stays as it is. */
  connect(): SupabaseClient | null;
  /** The login of the app. */
  main(): SupabaseClient | null;
  /** Forgets what `connect` kept on the device. */
  forget(): Promise<void>;
  open(url: string, back: string): Promise<{ type: string; url?: string }>;
  /** The address of the app to come back to. */
  back(): string;
  storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  };
  lateMs?: number;
}

export function createSocial(deps: SocialDeps) {
  /** An address that came to the app and nobody took yet. */
  let waiting: string | null = null;
  let taken: string | null = null;
  let away = false;
  const listeners = new Set<() => void>();

  const endTrip = () => deps.storage.removeItem(TRIP_KEY).catch(() => undefined);

  async function readTrip(): Promise<Trip | null> {
    try {
      const trip = JSON.parse((await deps.storage.getItem(TRIP_KEY)) ?? 'null') as Trip | null;
      return trip && Date.now() - trip.at < KEEP_MS ? trip : null;
    } catch {
      return null;
    }
  }

  /** Uses the code up: once for each address, however often it comes. */
  async function arrive(provider: SocialProvider, address: string): Promise<Went> {
    taken = address;
    waiting = null;
    const said = readSocialReturn(address);
    await endTrip();
    if (!said) return { problem: 'failed' };
    if ('problem' in said) return said;
    const client = deps.connect();
    if (!client) return { problem: 'failed' };
    try {
      const { data, error } = await client.auth.exchangeCodeForSession(said.code);
      if (error || !data.session) throw error ?? new Error('no session');
      const { user, access_token, refresh_token } = data.session;
      return {
        arrived: {
          provider,
          viewer: { id: user.id, email: user.email ?? null },
          metadata: user.user_metadata,
          session: { access_token, refresh_token },
          client,
        },
      };
    } catch (cause) {
      return { problem: toAppError(cause).code === 'offline' ? 'offline' : 'failed' };
    } finally {
      // It lives on in the memory of `client`; the app keeps its own.
      await deps.forget().catch(() => undefined);
    }
  }

  const late = () =>
    new Promise<string | null>((done) => {
      if (waiting) return done(waiting);
      const look = () => {
        clearTimeout(timer);
        listeners.delete(look);
        done(waiting);
      };
      const timer = setTimeout(look, deps.lateMs ?? LATE_MS);
      listeners.add(look);
    });

  return {
    /** Opens the page of the company and waits for the person. */
    async leave(trip: Omit<Trip, 'at'>): Promise<Went> {
      const client = deps.connect();
      if (!client) return { problem: 'failed' };
      waiting = null;
      away = true;
      try {
        await deps.storage
          .setItem(TRIP_KEY, JSON.stringify({ ...trip, at: Date.now() }))
          .catch(() => undefined);
        const { provider, options } = socialLogin(trip.provider, deps.back());
        const { data, error } = await client.auth.signInWithOAuth({
          provider,
          options: { ...options, skipBrowserRedirect: true },
        });
        if (error || !data.url) return { problem: 'failed' };
        let result: Awaited<ReturnType<SocialDeps['open']>>;
        try {
          result = await deps.open(data.url, deps.back());
        } catch {
          await endTrip();
          return { problem: 'blocked' };
        }
        const address = result.type === 'success' && result.url ? result.url : await late();
        // Closed. They may still finish in the browser: then `offer` has the address.
        return address ? await arrive(trip.provider, address) : { problem: 'stopped' };
      } finally {
        away = false;
      }
    },

    /** An address of the app that a company sent somebody back to. */
    offer(address: string): void {
      if (address === taken) return;
      waiting = address;
      listeners.forEach((listener) => listener());
    },

    /** Somebody came back without `leave` waiting: the app was closed meanwhile. */
    async pickUp(): Promise<{ trip: Trip; went: Promise<Went> } | null> {
      if (away || !waiting) return null;
      const address = waiting;
      waiting = null;
      const trip = await readTrip();
      return trip ? { trip, went: arrive(trip.provider, address) } : null;
    },

    onReturn(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Not known counts as agreed: the next screen asks before anything is sent. */
    async hasAgreed({ client, metadata }: Arrived): Promise<boolean> {
      try {
        const profile = await createAccountApi(client).getProfile();
        if (isCurrentTerms(profile?.agreed_version)) return true;
        if (!agreedAtSignUp(metadata)) return false;
        await createStartApi(client).agreeToTerms(TERMS_VERSION);
      } catch {
        // See above.
      }
      return true;
    },

    agree: ({ client }: Arrived) => createStartApi(client).agreeToTerms(TERMS_VERSION),

    /** Now the app itself is signed in. */
    async enter({ session }: Arrived): Promise<SocialProblem | null> {
      const main = deps.main();
      if (!main) return 'failed';
      const { error } = await main.auth.setSession(session);
      if (!error) return null;
      return toAppError(error).code === 'offline' ? 'offline' : 'failed';
    },
  };
}

export type Social = ReturnType<typeof createSocial>;

/** `blueprint://auth/return?...`, also as Expo Router hands it on. */
export const isSocialReturn = (path: string): boolean => /(^|\/)auth\/return\/?([?#]|$)/.test(path);
