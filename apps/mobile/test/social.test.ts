import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createSocial, isSocialReturn, type SocialDeps } from '../src/flow/social';

const BACK = 'blueprint://auth/return';
const WORDS = { any: true, mine: true, leftBy: null, givenTo: null };
const TRIP = { provider: 'kakao', step: 'join', words: WORDS } as const;

function world(open: SocialDeps['open'], user: Record<string, unknown> = {}) {
  const kept = new Map<string, string>();
  const profile = { agreed_version: null as string | null, reads: 0 };
  const auth = {
    signInWithOAuth: vi.fn(async (asked: { options: { redirectTo: string } }) => ({
      data: { url: `https://auth.example/?to=${asked.options.redirectTo}` },
      error: null,
    })),
    exchangeCodeForSession: vi.fn(async (code: string) =>
      code === 'good'
        ? {
            data: {
              session: {
                access_token: 'a',
                refresh_token: 'r',
                user: { id: 'u1', email: 'me@example.com', user_metadata: {}, ...user },
              },
            },
            error: null,
          }
        : { data: { session: null }, error: { message: 'bad code', status: 400 } },
    ),
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
  };
  const main = { setSession: vi.fn(async (_session: unknown) => ({ error: null as unknown })) };
  const client = {
    auth,
    from: () => {
      profile.reads += 1;
      throw new TypeError('Network request failed');
    },
  };
  const forget = vi.fn(async () => undefined);
  const social = createSocial({
    connect: () => client as unknown as SupabaseClient,
    main: () => ({ auth: main }) as unknown as SupabaseClient,
    forget,
    open,
    back: () => BACK,
    storage: {
      getItem: async (key) => kept.get(key) ?? null,
      setItem: async (key, value) => void kept.set(key, value),
      removeItem: async (key) => void kept.delete(key),
    },
    lateMs: 20,
  });
  return { social, auth, main, forget, kept };
}
const comes = (query: string) => async () => ({ type: 'success', url: `${BACK}${query}` });

describe('a simple login in the app', () => {
  it('comes back with a code, and the app is not signed in before it is told to', async () => {
    const { social, auth, main, forget, kept } = world(comes('?code=good'));
    const went = await social.leave(TRIP);
    expect(went).toMatchObject({
      arrived: { provider: 'kakao', viewer: { id: 'u1', email: 'me@example.com' } },
    });
    expect(auth.signInWithOAuth.mock.calls[0]![0]).toMatchObject({
      provider: 'kakao',
      options: {
        redirectTo: BACK,
        skipBrowserRedirect: true,
        queryParams: { scope: 'account_email' },
      },
    });
    expect(main.setSession).not.toHaveBeenCalled();
    expect(forget).toHaveBeenCalledOnce();
    expect(kept.size).toBe(0);
    if (!('arrived' in went)) throw new Error('did not arrive');
    expect(await social.enter(went.arrived)).toBeNull();
    expect(main.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' });
  });

  it.each([
    ['?error=access_denied', 'stopped'],
    ['?error=access_denied&error_code=provider_email_needs_verification', 'unconfirmed'],
    ['?error=server_error&error_code=unexpected_failure', 'failed'],
    ['?code=used', 'failed'],
    ['', 'failed'],
  ])('says what went wrong: %s', async (query, problem) => {
    const { social } = world(comes(query));
    expect(await social.leave(TRIP)).toEqual({ problem });
  });

  it('was closed, or no browser could be opened', async () => {
    const closed = world(async () => ({ type: 'cancel' }));
    expect(await closed.social.leave(TRIP)).toEqual({ problem: 'stopped' });
    const none = world(async () => {
      throw new Error('No matching browser activity');
    });
    expect(await none.social.leave(TRIP)).toEqual({ problem: 'blocked' });
  });

  it('takes an address that comes a moment after the app is in front', async () => {
    const { social, auth } = world(async () => {
      setTimeout(() => social.offer(`${BACK}?code=good`), 5);
      return { type: 'dismiss' };
    });
    expect(await social.leave(TRIP)).toHaveProperty('arrived');
    // The router brings the same address again: it is used up.
    social.offer(`${BACK}?code=good`);
    expect(await social.pickUp()).toBeNull();
    expect(auth.exchangeCodeForSession).toHaveBeenCalledOnce();
  });

  it('goes on when they finish in the browser after coming back once', async () => {
    const { social } = world(async () => ({ type: 'dismiss' }));
    const seen = vi.fn();
    social.onReturn(seen);
    expect(await social.leave(TRIP)).toEqual({ problem: 'stopped' });
    social.offer(`${BACK}?code=good`);
    expect(seen).toHaveBeenCalledOnce();
    const back = await social.pickUp();
    expect(back?.trip).toMatchObject(TRIP);
    expect(await back?.went).toHaveProperty('arrived');
  });

  it('takes no address that nobody here asked for', async () => {
    const { social, auth } = world(comes(''));
    social.offer(`${BACK}?code=good`);
    expect(await social.pickUp()).toBeNull();
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('leaves the question to the next screen when the agreement cannot be read', async () => {
    const { social } = world(comes('?code=good'));
    const went = await social.leave(TRIP);
    if (!('arrived' in went)) throw new Error('did not arrive');
    expect(await social.hasAgreed(went.arrived)).toBe(true);
  });

  it('knows its own address', () => {
    for (const path of [
      `${BACK}?code=1`,
      '/auth/return?code=1',
      'auth/return',
      `${BACK}#error=x`,
    ]) {
      expect(isSocialReturn(path)).toBe(true);
    }
    for (const path of ['/', 'blueprint://b/1', '/auth/returned', '/auth/confirm']) {
      expect(isSocialReturn(path)).toBe(false);
    }
  });
});
