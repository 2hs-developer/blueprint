import { describe, expect, it } from 'vitest';
import { createChunkedStorage } from '../src/lib/chunked-storage';

function memoryStore(limit: number) {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key: string) {
      return data.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      if (value.length > limit) throw new Error('value too large');
      data.set(key, value);
    },
    async removeItem(key: string) {
      data.delete(key);
    },
  };
}

describe('chunked secure storage', () => {
  it('stores a value larger than the per-key limit and reads it back', async () => {
    const backend = memoryStore(100);
    const storage = createChunkedStorage(backend, 100);
    const session = JSON.stringify({
      access_token: 'a'.repeat(950),
      refresh_token: 'r'.repeat(40),
    });
    await storage.setItem('session', session);
    expect(await storage.getItem('session')).toBe(session);
    expect(backend.data.size).toBeGreaterThan(10);
  });

  it('leaves nothing behind when a shorter value replaces a longer one or it is removed', async () => {
    const backend = memoryStore(100);
    const storage = createChunkedStorage(backend, 100);
    await storage.setItem('session', 'x'.repeat(450));
    await storage.setItem('session', 'short');
    expect(await storage.getItem('session')).toBe('short');
    expect([...backend.data.keys()].sort()).toEqual(['session', 'session.0']);
    await storage.removeItem('session');
    expect(backend.data.size).toBe(0);
    expect(await storage.getItem('session')).toBeNull();
  });

  it('treats a broken write as no value', async () => {
    const backend = memoryStore(100);
    const storage = createChunkedStorage(backend, 100);
    await storage.setItem('session', 'x'.repeat(250));
    backend.data.delete('session.1');
    expect(await storage.getItem('session')).toBeNull();
  });
});
