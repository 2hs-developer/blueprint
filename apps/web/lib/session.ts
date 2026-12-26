import type { AccountUser } from '@blueprint/client';

/** Everything here is free of the browser, so the order of things can be tested. */

interface StartOptions<Saved> {
  /** Who is signed in; may take long, because an old login is renewed first. */
  getUser(): Promise<AccountUser | null>;
  /** The user whose plans are on this device, if this browser holds a login. */
  readSaved(): Promise<Saved | null>;
  holdsLogin(): boolean;
  /** The device says that there is no connection. */
  offline: boolean;
  /** How long to wait before what is on this device is shown. */
  waitMs: number;
  /** The error says that the server was not reached: no answer about the login. */
  unreachable(error: unknown): boolean;
  onUser(user: AccountUser): void;
  onSaved(saved: Saved): void;
  onGuest(): void;
}

/**
 * Finds out who uses this page. Waiting long only means that saved plans may
 * be shown meanwhile: a browser that holds a login becomes a guest by an
 * answer, never by the clock.
 */
export function startSession<Saved>(options: StartOptions<Saved>) {
  const { getUser, readSaved, holdsLogin, onUser, onSaved, onGuest } = options;
  let active = true;
  let known = false;
  /** `getUser` is not through, or did not reach the server. */
  let open = true;

  const useSaved = async (answered: boolean) => {
    const saved = await readSaved().catch(() => null);
    if (!active || known) return;
    if (saved) {
      known = true;
      onSaved(saved);
    } else if (answered || !holdsLogin()) onGuest();
  };

  if (options.offline) void useSaved(false);
  const timer = setTimeout(() => {
    if (!known && holdsLogin()) void useSaved(false);
  }, options.waitMs);
  void getUser()
    .then((user) => {
      if (!active) return;
      open = false;
      clearTimeout(timer);
      if (!user) return useSaved(true);
      known = true;
      onUser(user);
    })
    .catch((error: unknown) => {
      open = holdsLogin() && options.unreachable(error);
      return useSaved(!open);
    });

  return {
    /** The login says who it is, or that it ended. */
    setKnown(value: boolean) {
      known = value;
    },
    /** Supabase gives no login (yet): while it is `open`, that is no answer. */
    noLogin: () => void (open && holdsLogin() ? undefined : useSaved(true)),
    stop() {
      active = false;
      clearTimeout(timer);
    },
  };
}

/**
 * Signs out or deletes the account, then removes what is on this device. Ends
 * only after that: showing the guest screen can load a new page, which would
 * cut the removal off. `mark` is for a page that is closed halfway.
 *
 * Also removes it when `action` fails but the login is gone all the same.
 */
export async function leaveDevice(steps: {
  action(): Promise<unknown>;
  holdsLogin(): boolean;
  mark(): void;
  unmark(): void;
  wipe(): Promise<void>;
}): Promise<void> {
  steps.mark();
  try {
    await steps.action();
  } catch (error) {
    if (steps.holdsLogin()) steps.unmark();
    // The mark stays when it could not be removed: the next start does it.
    else await steps.wipe().catch(() => undefined);
    throw error;
  }
  await steps.wipe().catch(() => undefined);
}

/**
 * Whether data on a device without a login is left from a sign-out. The data
 * of a login that only expired has an owner and no mark: its unsent changes
 * wait for that person to log in again.
 */
export const isLeftover = (marked: boolean, owner: string | null) => marked || owner === null;
