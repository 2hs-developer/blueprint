import type { OfflineStorage } from '@blueprint/client';

const DATABASE = 'blueprint';
const STORE = 'offline';
/** Some browsers never answer when storage is blocked. */
const OPEN_TIMEOUT_MS = 3000;

function asPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The offline data of this device in IndexedDB: one table of texts by key. */
export function createBrowserStorage(): OfflineStorage {
  let opening: Promise<IDBDatabase> | null = null;

  function open(): Promise<IDBDatabase> {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('storage timeout')), OPEN_TIMEOUT_MS);
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        clearTimeout(timer);
        const database = request.result;
        // Closed by the browser, or another tab needs a newer version: open again.
        const forget = () => {
          database.close();
          opening = null;
        };
        database.onclose = forget;
        database.onversionchange = forget;
        resolve(database);
      };
    }).catch((error: unknown) => {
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
    return done;
  }

  const store = async () => (await open()).transaction(STORE).objectStore(STORE);

  return {
    async getItem(key) {
      const value: unknown = await asPromise((await store()).get(key));
      return typeof value === 'string' ? value : null;
    },
    setItem: (key, value) => write((items) => void items.put(value, key)),
    removeItem: (key) => write((items) => void items.delete(key)),
    async getAllKeys() {
      return (await asPromise((await store()).getAllKeys())).map(String);
    },
  };
}
