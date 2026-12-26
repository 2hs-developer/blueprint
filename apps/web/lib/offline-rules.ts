import { describeOfflineStatus, type OfflineStatus, type TodayClock } from '@blueprint/client';

const BOARD_PATH = /^\/b\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The pages the service worker (public/sw.js) can open without a connection. */
export function opensOffline(pathname: string): boolean {
  return pathname === '/' || BOARD_PATH.test(pathname);
}

/**
 * Whether this browser still holds a login, also one that cannot be renewed
 * now. Without it, saved plans are never shown. Reads the cookie's name only.
 */
export function holdsLogin(cookies: string): boolean {
  return /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=[^;]/.test(cookies);
}

/**
 * The quiet line under the top bar. A change that is on its way with a
 * connection needs no words: only what stays behind does.
 */
export function offlineLine(
  status: OfflineStatus,
  clock: Pick<TodayClock, 'today' | 'utcOffsetMinutes'>,
): string | null {
  if (status.online && status.showing_saved_from === null && status.sync !== 'failed') return null;
  return describeOfflineStatus(
    { ...status, sync: status.sync === 'syncing' ? 'idle' : status.sync },
    clock,
  );
}

/** Whether waiting changes were just sent by themselves: the screen is then old. */
export function sentInBackground(before: OfflineStatus, after: OfflineStatus): boolean {
  return (
    before.sync === 'syncing' &&
    after.sync !== 'syncing' &&
    (after.waiting === 0 || after.notices.length > before.notices.length)
  );
}

/** Pause before the next try while something is wrong: 15 seconds, then longer. */
export function retryDelay(attempt: number): number {
  return Math.min(15_000 * 2 ** attempt, 5 * 60_000);
}
