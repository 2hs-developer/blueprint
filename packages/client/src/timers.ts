/**
 * Timers exist in browsers, React Native and Node, but this package is built
 * without the types of any one of them.
 */
const host = globalThis as unknown as {
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
};

export const startTimer = (run: () => void, ms: number): unknown => host.setTimeout(run, ms);
export const stopTimer = (timer: unknown): void => host.clearTimeout(timer);
