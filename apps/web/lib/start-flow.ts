import {
  createStartDraftStore,
  socialProviders,
  type OfflineStorage,
  type StartViewer,
} from '@blueprint/client';
import { createHandSent } from './hand-sent';

/** The new first flow. Off until `make-plan` and `start_plan` are deployed. */
export const START_FLOW = process.env.NEXT_PUBLIC_START_FLOW === '1';

/**
 * Simple logins that are set up on the server (`kakao,google`). Set up first:
 * a button without it leads to an error page. docs/social-login-setup.md.
 */
export const PROVIDERS = socialProviders(process.env.NEXT_PUBLIC_LOGIN_PROVIDERS);

const storage: OfflineStorage = {
  getItem: async (key) => window.localStorage.getItem(key),
  setItem: async (key, value) => window.localStorage.setItem(key, value),
  removeItem: async (key) => window.localStorage.removeItem(key),
  getAllKeys: async () => Object.keys(window.localStorage),
};

/** What is typed and not a plan yet, on this device. */
export const startDrafts = createStartDraftStore(storage);

export const handSent = createHandSent(storage);

/** On every sign-out, after deleting the account, and once a plan started. */
export async function clearStartDraft(): Promise<void> {
  await handSent.clear();
  await startDrafts.clear();
}

/** Someone who pressed the button before signing in: go on by itself. */
export async function wantsPlan(viewer: StartViewer): Promise<boolean> {
  const read = await startDrafts.read(viewer);
  return read.state === 'own' && read.draft.pressed;
}
