/**
 * Loads for one screen, where the newest one always wins.
 *
 * `open` says what the screen shows now; `reload` reads that again. Nobody
 * keeps a loader of their own, so a save that ends after the user moved to
 * another board reads the board on screen, never the one it was made on.
 */
export function createLatestLoad<T>(on: { loaded(value: T): void; failed(): void }) {
  let read: (() => Promise<T>) | null = null;
  let run = 0;
  let latest: Promise<void> = Promise.resolve();

  /** Resolves once the screen has the newest data (or could not get it). */
  function reload(): Promise<void> {
    if (!read) return Promise.resolve();
    const current = read;
    run += 1;
    const mine = run;
    latest = (async () => {
      try {
        const value = await current();
        if (mine === run) on.loaded(value);
      } catch {
        if (mine === run) on.failed();
      }
      if (mine !== run) await latest;
    })();
    return latest;
  }

  return {
    reload,
    open(next: () => Promise<T>): Promise<void> {
      read = next;
      return reload();
    },
    /** The screen is gone: whatever still arrives is ignored. */
    close() {
      read = null;
      run += 1;
      latest = Promise.resolve();
    },
  };
}
