import {
  createStartDraftStore,
  type StartDraftEdit,
  type StartDraftStore,
  type StartViewer,
} from '@blueprint/client';
import { PlanFormatSchema, type PlanFormat } from '@blueprint/shared-types';
import { secureStorage } from '../lib/storage';

/** The keys can only be asked for by name here, and the store has just one. */
export const startDrafts = createStartDraftStore({
  getItem: (key) => secureStorage.getItem(key),
  setItem: (key, value) => secureStorage.setItem(key, value),
  removeItem: (key) => secureStorage.removeItem(key),
  getAllKeys: async () => [],
});

/** Changes wait here between two saves, so that forgetting forgets them too. */
export function createKeeper(store: Pick<StartDraftStore, 'save' | 'clear'>) {
  let waiting: StartDraftEdit = {};
  return {
    keep(edit: StartDraftEdit) {
      waiting = { ...waiting, ...edit };
    },
    /** False when the device cannot keep it. */
    async flush(viewer: StartViewer): Promise<boolean> {
      const edit = waiting;
      waiting = {};
      return Object.keys(edit).length === 0 || store.save(edit, viewer);
    },
    forget(): Promise<void> {
      waiting = {};
      return store.clear();
    },
  };
}
export const keeper = createKeeper(startDrafts);

/**
 * The chosen shape of a plan that has not started, for the one who chose it.
 * A thin adapter until `StartDraft` has a field for it.
 */
const SHAPE_KEY = 'blueprint.start.shape';
export async function readShape(userId: string | null): Promise<PlanFormat | null> {
  const text = await secureStorage.getItem(SHAPE_KEY).catch(() => null);
  const [who, shape] = text?.split(' ') ?? [];
  const read = PlanFormatSchema.safeParse(shape);
  return userId !== null && who === userId && read.success ? read.data : null;
}
export const saveShape = (userId: string, shape: PlanFormat) =>
  secureStorage.setItem(SHAPE_KEY, `${userId} ${shape}`).catch(() => undefined);

/** Once the plan has started. */
export async function forgetStart(): Promise<void> {
  await Promise.allSettled([keeper.forget(), secureStorage.removeItem(SHAPE_KEY)]);
}

let people = 0;
const listeners = new Set<() => void>();
/** Counts who left: the first flow begins anew when it changes. */
export const goneCount = () => people;
export function onGone(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** Signed out: what was typed for a plan is not for the next person. */
export async function forgetPerson(): Promise<void> {
  await forgetStart();
  people += 1;
  listeners.forEach((listener) => listener());
}
