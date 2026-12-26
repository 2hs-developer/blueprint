import { createClient } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createSocial } from '../flow/social';
import type { KeyValueStore } from './chunked-storage';
import { secureStorage } from './storage';
import { extra, getSupabase } from './supabase';

/** Closes the small window of the browser preview; does nothing on a phone. */
WebBrowser.maybeCompleteAuthSession();

/**
 * React Native has no WebCrypto. Without it Supabase would send the secret of
 * the login itself instead of its hash, made with `Math.random`.
 */
function bringCrypto() {
  const place = globalThis as { crypto?: { subtle?: unknown } };
  if (place.crypto?.subtle) return;
  const crypto = {
    ...place.crypto,
    getRandomValues: Crypto.getRandomValues,
    randomUUID: Crypto.randomUUID,
    subtle: {
      digest(name: string, data: BufferSource) {
        if (name !== 'SHA-256') throw new Error(`${name} is not here`);
        return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
      },
    },
  };
  Object.defineProperty(globalThis, 'crypto', { value: crypto, configurable: true });
}

const KEY = 'bp-oauth';

/**
 * On the device, because Android may close the app behind the browser, and in
 * memory, where the login stays after `forget` until the person has agreed.
 */
function storageOfOne(): KeyValueStore {
  const memory = new Map<string, string>();
  return {
    getItem: async (key) => memory.get(key) ?? secureStorage.getItem(key),
    async setItem(key, value) {
      memory.set(key, value);
      await secureStorage.setItem(key, value);
    },
    async removeItem(key) {
      memory.delete(key);
      await secureStorage.removeItem(key);
    },
  };
}

export const social = createSocial({
  connect() {
    const { supabaseUrl: url, supabaseAnonKey: key } = extra;
    if (!url || !key) return null;
    bringCrypto();
    return createClient(url, key, {
      auth: {
        flowType: 'pkce',
        storage: storageOfOne(),
        storageKey: KEY,
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  },
  main: getSupabase,
  forget: () => secureStorage.removeItem(KEY),
  open: (url, back) => WebBrowser.openAuthSessionAsync(url, back),
  back: () => Linking.createURL('auth/return'),
  storage: secureStorage,
});
