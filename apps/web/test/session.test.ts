import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLeftover, leaveDevice, startSession } from '../lib/session';

const USER = { id: 'u', email: '', name: '' };

describe('who uses this page', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function start(options: { login?: boolean; saved?: string | null; offline?: boolean } = {}) {
    const { login = true, saved = null, offline = false } = options;
    const seen: string[] = [];
    let answer!: (user: typeof USER | null) => void;
    let fail!: (error: Error) => void;
    const session = startSession({
      getUser: () => new Promise<typeof USER | null>((a, b) => ([answer, fail] = [a, b])),
      readSaved: async () => saved,
      holdsLogin: () => login,
      offline,
      unreachable: (error) => (error as Error).message === 'away',
      waitMs: 3000,
      onUser: () => void seen.push('user'),
      onSaved: () => void seen.push('saved'),
      onGuest: () => void seen.push('guest'),
    });
    return { session, seen, answer, fail };
  }

  it('waits for a slow login when nothing is saved, and never calls it a guest', async () => {
    const { seen, answer } = start();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen).toEqual([]);
    answer(USER);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual(['user']);
  });

  it('shows saved plans meanwhile', async () => {
    const { seen } = start({ saved: 'plans' });
    await vi.advanceTimersByTimeAsync(2999);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toEqual(['saved']);
  });

  it('is a guest after the answer that there is no login, or none that works', async () => {
    const none = start({ login: false });
    none.answer(null);
    const broken = start();
    broken.fail(new Error('expired'));
    await vi.advanceTimersByTimeAsync(0);
    expect(none.seen).toEqual(['guest']);
    expect(broken.seen).toEqual(['guest']);
  });

  it('is no guest while the server is away, whichever part says so first', async () => {
    const { session, seen, fail } = start();
    session.noLogin();
    await vi.advanceTimersByTimeAsync(5000);
    fail(new Error('away'));
    await vi.advanceTimersByTimeAsync(0);
    session.noLogin();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual([]);
    const saved = start({ saved: 'plans' });
    saved.fail(new Error('away'));
    await vi.advanceTimersByTimeAsync(0);
    expect(saved.seen).toEqual(['saved']);
    const guest = start({ login: false });
    guest.fail(new Error('away'));
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.seen).toEqual(['guest']);
  });

  it('decides at once without a connection, unless a login is held', async () => {
    const guest = start({ login: false, offline: true });
    const saved = start({ saved: 'plans', offline: true });
    const held = start({ offline: true });
    await vi.advanceTimersByTimeAsync(0);
    expect([guest.seen, saved.seen, held.seen]).toEqual([['guest'], ['saved'], []]);
  });
});

describe('leaving this device', () => {
  function leave(options: { fails?: boolean; login?: boolean; wipeFails?: boolean } = {}) {
    const steps: string[] = [];
    const done = leaveDevice({
      async action() {
        steps.push('action');
        if (options.fails) throw new Error('session_expired');
      },
      holdsLogin: () => options.login ?? false,
      mark: () => void steps.push('mark'),
      unmark: () => void steps.push('unmark'),
      async wipe() {
        await new Promise((resolve) => setTimeout(resolve, 5));
        steps.push('wiped');
        if (options.wipeFails) throw new Error('storage');
      },
    }).then(
      () => steps.push('guest'),
      () => steps.push('failed'),
    );
    return done.then(() => steps);
  }

  it('ends only when the device is clean', async () => {
    expect(await leave()).toEqual(['mark', 'action', 'wiped', 'guest']);
  });

  it('also cleans when deleting ends with a login that is gone', async () => {
    expect(await leave({ fails: true })).toEqual(['mark', 'action', 'wiped', 'failed']);
  });

  it('keeps everything when it failed and the person is still signed in', async () => {
    expect(await leave({ fails: true, login: true })).toEqual([
      'mark',
      'action',
      'unmark',
      'failed',
    ]);
  });

  it('leaves the mark for the next start when cleaning fails', async () => {
    expect(await leave({ wipeFails: true })).toEqual(['mark', 'action', 'wiped', 'guest']);
  });

  it('tells what a sign-out left from what an expired login keeps', () => {
    expect(isLeftover(true, 'someone')).toBe(true);
    expect(isLeftover(false, null)).toBe(true);
    expect(isLeftover(false, 'someone')).toBe(false);
  });
});
