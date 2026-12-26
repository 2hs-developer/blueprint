'use client';

import {
  AppError,
  createBoardsApi,
  createHabitsApi,
  createOfflineApi,
  createTodayApi,
  goalSaves,
  readOfflineOwner,
  socialProviders,
  type AccountUser,
  type BoardDetail,
  type ChangeResult,
  type Completable,
  type LastWork,
  type OfflineApi,
  type OfflineStatus,
  type OfflineStorage,
  type ProgressChangeInput,
  type RecentChange,
  type TodayApi,
} from '@blueprint/client';
import {
  IdSchema,
  ProfileSchema,
  TimestampSchema,
  type GoalNode,
  type Profile,
} from '@blueprint/shared-types';
import { useSyncExternalStore } from 'react';
import { holdsLogin, opensOffline, retryDelay, sentInBackground } from './offline-rules';
import { createBrowserStorage } from './offline-storage';
import { isLeftover } from './session';
import { getSupabase } from './supabase';

/** Screens read again on this: waiting changes were sent, or it is time to retry. */
export const READ_AGAIN = 'blueprint:read-again';

interface Offline {
  api: OfflineApi;
  storage: OfflineStorage;
}

let instance: Offline | null | undefined;

/** The plans on this device (issue #9), one for the whole tab. */
function getOffline(): Offline | null {
  if (instance !== undefined || typeof window === 'undefined') return instance ?? null;
  const client = getSupabase();
  if (!client) return (instance = null);
  const boards = createBoardsApi(client, 'web');
  const habits = createHabitsApi(client, 'web');
  const storage = createBrowserStorage();
  const api = createOfflineApi({
    client,
    boards,
    habits,
    today: createTodayApi(client, boards, habits),
    storage,
    source: 'web',
    // Two tabs must not write over each other. Missing only without HTTPS.
    ...(navigator.locks
      ? {
          lock: <T>(name: string, task: () => Promise<T>) =>
            navigator.locks.request(name, task) as Promise<T>,
        }
      : {}),
  });
  instance = { api, storage };
  watch(api);
  return instance;
}

/** Tells the module about the connection and keeps trying while it is bad. */
function watch(api: OfflineApi) {
  let timer: number | undefined;
  let attempt = 0;
  let before = api.getStatus();

  const wrong = (status: OfflineStatus) =>
    navigator.onLine && (!status.online || status.sync === 'failed');
  const plan = () => {
    timer ??= window.setTimeout(() => {
      timer = undefined;
      attempt += 1;
      const status = api.getStatus();
      if (document.visibilityState !== 'visible' || !wrong(status)) return;
      if (status.waiting > 0) void api.sync().finally(() => wrong(api.getStatus()) && plan());
      else window.dispatchEvent(new Event(READ_AGAIN));
    }, retryDelay(attempt));
  };

  api.subscribe((status) => {
    // A tap reads the screen again itself, once its own change is through.
    if (sentInBackground(before, status) && goalSaves.getShown().size === 0) {
      window.dispatchEvent(new Event(READ_AGAIN));
    }
    before = status;
    if (wrong(status)) plan();
    else attempt = 0;
  });
  const onConnection = () => api.setOnline(navigator.onLine);
  onConnection();
  window.addEventListener('online', onConnection);
  window.addEventListener('offline', onConnection);
  document.addEventListener('visibilitychange', () => {
    // Another tab may have left changes behind.
    if (document.visibilityState === 'visible') void api.sync();
  });
}

let opened: { userId: string; ready: Promise<void> } | null = null;

/** Set while someone signs out: a page closed halfway is finished by the next. */
const LEAVING_KEY = 'blueprint.signed-out';

function isMarked(): boolean {
  try {
    return window.localStorage.getItem(LEAVING_KEY) !== null;
  } catch {
    return false;
  }
}

export function markLeaving(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(LEAVING_KEY, '1');
    else window.localStorage.removeItem(LEAVING_KEY);
  } catch {
    // Without it the removal still runs, only not after a page closed halfway.
  }
}

/** After a sign-out a screen that is still there must not start again. */
let left = false;

/** The module for the signed-in user, ready to read. */
export async function openOffline(userId: string): Promise<OfflineApi> {
  const offline = getOffline();
  if (!offline) throw new AppError('unknown');
  if (opened?.userId !== userId) {
    if (left && !holdsLogin(document.cookie)) throw new AppError('session_expired');
    left = false;
    const cleaned = isMarked() ? removeAll(offline).catch(() => undefined) : Promise.resolve();
    opened = { userId, ready: cleaned.then(() => offline.api.open(userId)) };
  }
  await opened.ready;
  return offline.api;
}

/** Stops using the data; what waits is kept for the next login of this user. */
export async function closeOffline(): Promise<void> {
  opened = null;
  const offline = getOffline();
  if (!offline) return;
  offline.api.close();
  // Signed out in another tab: also drop what this one wrote meanwhile.
  await clearLeftovers();
}

/** Without a login: removes what a sign-out that was cut off left behind. */
export async function clearLeftovers(): Promise<void> {
  const offline = getOffline();
  if (!offline) return;
  const owner = await readOfflineOwner(offline.storage);
  if (opened || !isLeftover(isMarked(), owner)) return;
  await removeAll(offline).catch(() => undefined);
}

async function removeAll(offline: Offline): Promise<void> {
  await offline.api.wipe();
  markLeaving(false);
}

/** Another tab can hold the data; signing out does not wait for it forever. */
const WIPE_WAIT_MS = 5000;

/** After signing out or deleting the account: nothing stays on this device. */
export async function wipeOffline(): Promise<void> {
  opened = null;
  left = true;
  const offline = getOffline();
  if (!offline) return;
  const removed = removeAll(offline);
  await Promise.race([
    removed,
    new Promise<void>((resolve) => window.setTimeout(resolve, WIPE_WAIT_MS)),
  ]);
}

const noStatus = () => null;
const subscribe = (listener: () => void) =>
  getOffline()?.api.subscribe(listener) ?? (() => undefined);

/** Null until the page runs in the browser. */
export function useOfflineStatus(): OfflineStatus | null {
  return useSyncExternalStore(subscribe, () => getOffline()?.api.getStatus() ?? null, noStatus);
}

/** False when the browser says so, and when the server does not answer. */
export const isOnline = () => navigator.onLine && (getOffline()?.api.getStatus().online ?? true);

// --- What the web keeps next to the plans --------------------------------------
// Under the module's per-user prefix, so its cleaning up covers these too.

const recordKey = (userId: string, name: string) => `blueprint.offline.${userId}.web-${name}`;

async function writeRecord(userId: string, name: string, value: unknown): Promise<void> {
  if (opened?.userId !== userId) return;
  await opened.ready;
  if (opened?.userId !== userId) return;
  await getOffline()
    ?.storage.setItem(recordKey(userId, name), JSON.stringify(value))
    .catch(() => undefined);
}

async function readRecord(userId: string, name: string): Promise<Record<string, unknown> | null> {
  try {
    const text = await getOffline()?.storage.getItem(recordKey(userId, name));
    return text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface SavedAccount {
  user: AccountUser;
  profile: Profile;
}

/** Name, email and answers of the user: never a token. */
export const saveAccount = (account: SavedAccount) =>
  writeRecord(account.user.id, 'account', account);

export async function readSavedAccount(userId: string): Promise<SavedAccount | null> {
  const raw = await readRecord(userId, 'account');
  const user = raw?.user as Partial<AccountUser> | undefined;
  const profile = ProfileSchema.safeParse(raw?.profile);
  if (user?.id !== userId || !profile.success || profile.data.user_id !== userId) return null;
  return {
    user: {
      id: userId,
      email: String(user.email ?? ''),
      name: String(user.name ?? ''),
      ...(Array.isArray(user.socials)
        ? { socials: socialProviders(user.socials.join(',')), password: user.password === true }
        : {}),
    },
    profile: profile.data,
  };
}

/**
 * Who used this browser last and is still signed in, for a start without a
 * connection: an expired login cannot be renewed then.
 */
export async function readOfflineAccount(): Promise<SavedAccount | null> {
  const offline = getOffline();
  if (!offline || !holdsLogin(document.cookie)) return null;
  const owner = await readOfflineOwner(offline.storage);
  return owner ? readSavedAccount(owner) : null;
}

/** Which board opens first; without an answer, the one known last. */
export async function lastWork(userId: string, today: TodayApi): Promise<LastWork | null> {
  try {
    if (!navigator.onLine) throw new AppError('offline');
    const last = await today.lastWorkedOnBoard();
    void writeRecord(userId, 'last-work', last);
    return last;
  } catch {
    const raw = await readRecord(userId, 'last-work');
    const board = IdSchema.safeParse(raw?.board_id);
    const at = TimestampSchema.safeParse(raw?.logged_at);
    return board.success && at.success ? { board_id: board.data, logged_at: at.data } : null;
  }
}

// --- Changes that also work without a connection --------------------------------

/** A change that was not taken counts as a failed save; the line says why. */
async function taken(change: Promise<ChangeResult>): Promise<void> {
  const result = await change;
  if (result === 'kept_other' || result === 'refused') throw new AppError('progress_changed');
}

/** Completion, progress, undo and habit checks of the goals of one board. */
export function goalChanges(offline: OfflineApi, detail: BoardDetail) {
  const boardId = detail.board.id;
  const known = (item: Completable) => {
    const goal = detail.goals.find(({ id }) => id === item.goal_id);
    return { ...item, title: goal?.title ?? '', progress_pct: goal?.progress_pct ?? 0 };
  };
  return {
    completeGoal: (item: Completable, clock: { today: string }) =>
      taken(offline.completeGoal(boardId, known(item), clock)),
    uncompleteGoal: (item: Completable, clock: { today: string }) =>
      taken(offline.uncompleteGoal(boardId, known(item), clock)),
    undoChange: (change: RecentChange) => taken(offline.undoChange(boardId, change)),
    setProgress: (
      goal: GoalNode,
      cellId: string,
      input: ProgressChangeInput,
      options?: { undo?: boolean },
    ) => taken(offline.setProgress(goal, cellId, input, options)),
  };
}

export type GoalChanges = ReturnType<typeof goalChanges>;

/** For the screens; null before the browser runs or without a configuration. */
export function boardChanges(detail: BoardDetail | null | undefined): GoalChanges | null {
  const offline = getOffline();
  return offline && detail ? goalChanges(offline.api, detail) : null;
}

export const resolveNotice = (id: string, answer: 'switch' | 'dismiss') =>
  getOffline()?.api.resolveNotice(id, answer);

export const syncNow = () => getOffline()?.api.sync();

/** Brings the number of waiting changes up to date, other tabs included. */
export const recountWaiting = async () => {
  await getOffline()
    ?.api.recount()
    .catch(() => undefined);
};

// --- The app shell ---------------------------------------------------------------

/** Lets the app open without a connection; see public/sw.js. */
export async function registerShell(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    const { active } = await navigator.serviceWorker.ready;
    // This page came before the worker: hand over the files it loaded (fonts).
    const files = performance.getEntriesByType('resource').map((entry) => entry.name);
    active?.postMessage({ type: 'keep', files });
  } catch {
    // Without it everything works as before, only not after a reload offline.
  }
}

/** Opens a page of this app without a connection, if the worker can. */
export function goOffline(href: string): boolean {
  const { pathname } = new URL(href, window.location.href);
  if (!navigator.serviceWorker?.controller || !opensOffline(pathname)) return false;
  window.location.assign(href);
  return true;
}
