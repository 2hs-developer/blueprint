/** The small async key-value API of a secure store. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * Secure stores limit the size of one value (about 2 KB on some devices) and
 * a login session is larger, so a value is split over several keys:
 * `key` holds the number of parts, `key.0`, `key.1`, ... hold the parts.
 */
export function createChunkedStorage(store: KeyValueStore, chunkSize = 1800): KeyValueStore {
  async function removeParts(key: string, from = 0) {
    const count = Number((await store.getItem(key)) ?? 0);
    for (let index = from; index < count; index += 1) await store.removeItem(`${key}.${index}`);
  }

  return {
    async getItem(key) {
      const count = Number(await store.getItem(key));
      if (!Number.isInteger(count) || count <= 0) return null;
      const parts: string[] = [];
      for (let index = 0; index < count; index += 1) {
        const part = await store.getItem(`${key}.${index}`);
        // A missing part means a broken write: treat the value as absent.
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    },
    async setItem(key, value) {
      const parts: string[] = [];
      for (let start = 0; start < value.length; start += chunkSize) {
        parts.push(value.slice(start, start + chunkSize));
      }
      await removeParts(key, parts.length);
      for (const [index, part] of parts.entries()) await store.setItem(`${key}.${index}`, part);
      await store.setItem(key, String(parts.length));
    },
    async removeItem(key) {
      await removeParts(key);
      await store.removeItem(key);
    },
  };
}
