import type { OfflineStorage } from '@blueprint/client';

const KEY = 'blueprint.start-sent';

/** Lines that were sent to become a plan, and the plans there were before. */
export interface HandSent {
  change_id: string;
  boards: readonly string[];
}

/**
 * Kept from the first press until a plan started: when the answer got lost,
 * only a plan that is not among `boards` can be the one of these lines.
 */
export function createHandSent(
  storage: Pick<OfflineStorage, 'getItem' | 'setItem' | 'removeItem'>,
) {
  /** For a device that keeps nothing. */
  let kept: HandSent | null = null;
  return {
    async read(change_id: string): Promise<HandSent | null> {
      if (kept?.change_id === change_id) return kept;
      try {
        const raw = JSON.parse((await storage.getItem(KEY)) ?? 'null') as Partial<HandSent> | null;
        return raw?.change_id === change_id &&
          Array.isArray(raw.boards) &&
          raw.boards.every((id) => typeof id === 'string')
          ? { change_id, boards: raw.boards }
          : null;
      } catch {
        return null;
      }
    },
    async write(sent: HandSent): Promise<void> {
      kept = sent;
      await storage.setItem(KEY, JSON.stringify(sent)).catch(() => undefined);
    },
    async clear(): Promise<void> {
      kept = null;
      await storage.removeItem(KEY).catch(() => undefined);
    },
  };
}
