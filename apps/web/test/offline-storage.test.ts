import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_ANSWER_MS, createBrowserStorage } from '../lib/offline-storage';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** How long until it fails, in milliseconds. */
async function failsAfter(task: () => Promise<unknown>): Promise<number> {
  const start = Date.now();
  let end: number | undefined;
  void task().catch(() => (end = Date.now()));
  while (end === undefined && Date.now() - start < 60_000) await vi.advanceTimersByTimeAsync(100);
  return (end ?? Infinity) - start;
}

it('waits once for a database that never opens', async () => {
  const open = vi.fn(() => ({}));
  const storage = createBrowserStorage(() => ({ open }) as unknown as IDBFactory);
  expect(await failsAfter(() => storage.getItem('a'))).toBe(NO_ANSWER_MS);
  expect(await failsAfter(() => storage.getItem('a'))).toBe(0);
  expect(await failsAfter(() => storage.setItem('a', 'b'))).toBe(0);
  expect(await failsAfter(() => storage.getAllKeys())).toBe(0);
  expect(open).toHaveBeenCalledTimes(1);
});

it('waits once for a database that opens and then stops answering', async () => {
  const database = {
    transaction: () => ({ objectStore: () => ({ get: () => ({}), put: () => ({}) }) }),
  };
  const storage = createBrowserStorage(
    () =>
      ({
        open() {
          const request = { result: database, onsuccess: () => undefined };
          setTimeout(() => request.onsuccess(), 10);
          return request;
        },
      }) as unknown as IDBFactory,
  );
  expect(await failsAfter(() => storage.getItem('a'))).toBeGreaterThanOrEqual(NO_ANSWER_MS);
  expect(await failsAfter(() => storage.setItem('a', 'b'))).toBe(0);
});

it('tries again after an ordinary failure', async () => {
  const open = vi.fn(() => {
    const request = { error: new Error('blocked'), onerror: () => undefined };
    setTimeout(() => request.onerror(), 10);
    return request;
  });
  const storage = createBrowserStorage(() => ({ open }) as unknown as IDBFactory);
  await failsAfter(() => storage.getItem('a'));
  await failsAfter(() => storage.getItem('a'));
  expect(open).toHaveBeenCalledTimes(2);
});
