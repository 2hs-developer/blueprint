import { IdSchema, TimestampSchema } from '@blueprint/shared-types';
import { AppError } from '../account/errors.js';

/**
 * Where the platform keeps offline data. AsyncStorage already has this shape;
 * the web wraps IndexedDB (or localStorage). Use ordinary app storage, not the
 * secure storage that holds the login session.
 */
export interface OfflineStorage {
  getItem(key: string): Promise<string | null>;
  /** Rejects when the value cannot be stored, e.g. when the device is full. */
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

/**
 * Runs tasks of one name one at a time. The default covers one process. The
 * web must pass `navigator.locks` so that two tabs do not write over each other.
 */
export type OfflineLock = <T>(name: string, task: () => Promise<T>) => Promise<T>;

export const OFFLINE_KEY_PREFIX = 'blueprint.offline.';
/** Raise when the stored shape changes; older data is then dropped, never shown. */
export const OFFLINE_DATA_VERSION = 1;
/** Characters of cached plans kept per device (localStorage allows about 5 million). */
export const OFFLINE_MAX_CHARS = 2_000_000;

const OWNER_KEY = `${OFFLINE_KEY_PREFIX}owner`;
const PLAN_PREFIX = 'plan.';

const storageFull = () =>
  new AppError(
    'unknown',
    '기기에 저장 공간이 부족해서 바꾼 내용을 담아 두지 못했어요. 공간을 비우고 다시 시도해 주세요.',
  );

export function createMemoryStorage(initial: Record<string, string> = {}): OfflineStorage {
  const items = new Map(Object.entries(initial));
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => void items.set(key, value),
    removeItem: async (key) => void items.delete(key),
    getAllKeys: async () => [...items.keys()],
  };
}

function createProcessLock(): OfflineLock {
  const tails = new Map<string, Promise<unknown>>();
  return <T>(name: string, task: () => Promise<T>): Promise<T> => {
    const result = (tails.get(name) ?? Promise.resolve()).then(task);
    tails.set(
      name,
      result.catch(() => undefined),
    );
    return result;
  };
}

const processLocks = new WeakMap<OfflineStorage, OfflineLock>();

/** One lock per storage, so two modules over the same storage take turns. */
export function defaultLock(storage: OfflineStorage): OfflineLock {
  const lock = processLocks.get(storage) ?? createProcessLock();
  processLocks.set(storage, lock);
  return lock;
}

async function removeKeys(
  storage: OfflineStorage,
  matches: (key: string) => boolean,
): Promise<void> {
  const keys = (await storage.getAllKeys()).filter(
    (key) => key.startsWith(OFFLINE_KEY_PREFIX) && matches(key),
  );
  const results = await Promise.allSettled(keys.map((key) => storage.removeItem(key)));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

/** Removes everything this module stored, for every user. */
export function clearOfflineData(storage: OfflineStorage): Promise<void> {
  return removeKeys(storage, () => true);
}

/**
 * The user whose plans are on this device, or null. For a cold start without
 * a connection: Supabase cannot renew an expired session then, so it cannot
 * say who is signed in. Holds only the user id.
 */
export async function readOfflineOwner(storage: OfflineStorage): Promise<string | null> {
  try {
    const owner = IdSchema.safeParse(await storage.getItem(OWNER_KEY));
    return owner.success ? owner.data : null;
  } catch {
    return null;
  }
}

export interface StoredRecord<T> {
  saved_at: string;
  data: T;
}

export type RecordResult<T> =
  | { state: 'ok'; record: StoredRecord<T> }
  | { state: 'missing' }
  /** Not JSON, another version, another user, or data that fails validation. */
  | { state: 'damaged' };

/** The records of one user. Callers hold the lock around read-modify-write. */
export function createUserStore(storage: OfflineStorage, userId: string, maxChars: number) {
  const prefix = `${OFFLINE_KEY_PREFIX}${userId}.`;
  const planPrefix = `${prefix}${PLAN_PREFIX}`;

  const encode = (data: unknown, savedAt: string) =>
    JSON.stringify({ version: OFFLINE_DATA_VERSION, user_id: userId, saved_at: savedAt, data });

  /** Cached plans, oldest first. */
  async function listPlans(): Promise<{ key: string; saved_at: string; size: number }[]> {
    const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(planPrefix));
    const plans = await Promise.all(
      keys.map(async (key) => {
        const value = (await storage.getItem(key)) ?? '';
        // `saved_at` comes before `data`, so the plan need not be parsed.
        const saved_at = /"saved_at":"([^"]*)"/.exec(value.slice(0, 200))?.[1] ?? '';
        return { key, saved_at, size: value.length };
      }),
    );
    return plans.sort((a, b) => (a.saved_at < b.saved_at ? -1 : a.saved_at > b.saved_at ? 1 : 0));
  }

  /** Writes a value; when the device is full, makes room by dropping old plans. */
  async function writeMakingRoom(key: string, value: string): Promise<boolean> {
    for (;;) {
      try {
        await storage.setItem(key, value);
        return true;
      } catch {
        const oldest = (await listPlans()).find((plan) => plan.key !== key);
        if (!oldest) return false;
        await storage.removeItem(oldest.key);
      }
    }
  }

  /** Rejects only when the storage itself fails. `parse` throws on bad data. */
  async function read<T>(name: string, parse: (data: unknown) => T): Promise<RecordResult<T>> {
    const raw = await storage.getItem(prefix + name);
    if (raw === null) return { state: 'missing' };
    try {
      const envelope = JSON.parse(raw) as Record<string, unknown>;
      if (envelope.version !== OFFLINE_DATA_VERSION || envelope.user_id !== userId) {
        return { state: 'damaged' };
      }
      const saved_at = TimestampSchema.parse(envelope.saved_at);
      return { state: 'ok', record: { saved_at, data: parse(envelope.data) } };
    } catch {
      return { state: 'damaged' };
    }
  }

  return {
    async claim(): Promise<void> {
      await removeKeys(storage, (key) => key !== OWNER_KEY && !key.startsWith(prefix));
      await writeMakingRoom(OWNER_KEY, userId);
    },

    read,

    /** A cached copy, or null. A copy that cannot be trusted is deleted. */
    async readCache<T>(name: string, parse: (data: unknown) => T): Promise<StoredRecord<T> | null> {
      try {
        const result = await read(name, parse);
        if (result.state === 'ok') return result.record;
        if (result.state === 'damaged') await storage.removeItem(prefix + name);
      } catch {
        // Unreadable storage is the same as no saved copy.
      }
      return null;
    },

    /** Saves a cached copy if there is room. Never fails: the server has the data. */
    async writeCache(name: string, data: unknown, savedAt: string): Promise<void> {
      const key = prefix + name;
      const value = encode(data, savedAt);
      try {
        if (value.length <= maxChars) {
          const others = (await listPlans()).filter((plan) => plan.key !== key);
          let total = others.reduce((sum, plan) => sum + plan.size, value.length);
          for (const plan of others) {
            if (total <= maxChars) break;
            await storage.removeItem(plan.key);
            total -= plan.size;
          }
          if (await writeMakingRoom(key, value)) return;
        }
        // An older copy must not outlive a newer one that did not fit.
        await storage.removeItem(key);
      } catch {
        // Reading keeps working online without a saved copy.
      }
    },

    /** Saves what must not be lost (the change queue). Rejects when it cannot. */
    async writeDurable(name: string, data: unknown, savedAt: string): Promise<void> {
      if (!(await writeMakingRoom(prefix + name, encode(data, savedAt)))) throw storageFull();
    },

    async removeCache(name: string): Promise<void> {
      await storage.removeItem(prefix + name).catch(() => undefined);
    },

    /** Drops the plans of boards that no longer exist. */
    async keepPlans(boardIds: ReadonlySet<string>): Promise<void> {
      await removeKeys(
        storage,
        (key) => key.startsWith(planPrefix) && !boardIds.has(key.slice(planPrefix.length)),
      ).catch(() => undefined);
    },
  };
}

export type UserStore = ReturnType<typeof createUserStore>;

export const planRecord = (boardId: string) => `${PLAN_PREFIX}${boardId}`;
