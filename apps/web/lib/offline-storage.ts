import type { OfflineStorage } from '@blueprint/client';

const DATABASE = 'blueprint';
const STORE = 'offline';
/** Some browsers never answer when storage is blocked. */
export const NO_ANSWER_MS = 3000;
/** Waited for in parts: a page that was asleep first gets the answers it missed. */
const PARTS = 6;

function asPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The offline data of this device in IndexedDB: one table of texts by key. */
export function createBrowserStorage(factory: () => IDBFactory = () => indexedDB): OfflineStorage {
  let opening: Promise<IDBDatabase> | null = null;
  /** Set once it did not answer: nobody waits for it again on this page. */
  let silent: Error | null = null;

  /** `task`, or a failure when there is no answer in time. */
  function answer<T>(task: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      const wait = (parts: number) => {
        timer = setTimeout(() => {
          if (parts > 1) return wait(parts - 1);
          silent ??= new Error('storage timeout');
          reject(silent);
        }, NO_ANSWER_MS / PARTS);
      };
      wait(PARTS);
      task.then(resolve, reject).finally(() => clearTimeout(timer));
    });
  }

  function open(): Promise<IDBDatabase> {
    if (silent) return Promise.reject(silent);
    opening ??= answer(
      new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory().open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          // Too late: nobody uses it any more.
          if (silent) return database.close();
          // Closed by the browser, or another tab needs a newer version: open again.
          const forget = () => {
            database.close();
            opening = null;
          };
          database.onclose = forget;
          database.onversionchange = forget;
          resolve(database);
        };
      }),
    ).catch((error: unknown) => {
      opening = null;
      throw error;
    });
    return opening;
  }

  /** Resolves when the browser has written it, not only taken it on. */
  async function write(change: (store: IDBObjectStore) => void): Promise<void> {
    const transaction = (await open()).transaction(STORE, 'readwrite');
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    change(transaction.objectStore(STORE));
    return answer(done);
  }

  const store = async () => (await open()).transaction(STORE).objectStore(STORE);

  return {
    async getItem(key) {
      const value: unknown = await answer(asPromise((await store()).get(key)));
      return typeof value === 'string' ? value : null;
    },
    setItem: (key, value) => write((items) => void items.put(value, key)),
    removeItem: (key) => write((items) => void items.delete(key)),
    async getAllKeys() {
      return (await answer(asPromise((await store()).getAllKeys()))).map(String);
    },
  };
}
