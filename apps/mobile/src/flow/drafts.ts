import { createStartDraftStore } from '@blueprint/client';
import { secureStorage } from '../lib/storage';

/** The keys can only be asked for by name here, and the store has just one. */
export const startDrafts = createStartDraftStore({
  getItem: (key) => secureStorage.getItem(key),
  setItem: (key, value) => secureStorage.setItem(key, value),
  removeItem: (key) => secureStorage.removeItem(key),
  getAllKeys: async () => [],
});

/** Which button was pressed: the line for the AI, or the list written by hand. */
export type StartWay = 'line' | 'hand';
const WAY_KEY = 'blueprint.start.way';

export const readWay = (): Promise<StartWay> =>
  secureStorage
    .getItem(WAY_KEY)
    .catch(() => null)
    .then((way) => (way === 'hand' ? 'hand' : 'line'));
export const saveWay = (way: StartWay) =>
  secureStorage.setItem(WAY_KEY, way).catch(() => undefined);

/** What was typed for a plan is not for the next person who signs in here. */
export async function forgetStart(): Promise<void> {
  await Promise.allSettled([startDrafts.clear(), secureStorage.removeItem(WAY_KEY)]);
}
