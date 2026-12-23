import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createChunkedStorage, type KeyValueStore } from './chunked-storage';

// The device's secure storage (Keychain / Keystore). In the browser preview,
// where it does not exist, the browser's own storage is used instead.
const native: KeyValueStore = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

const browser: KeyValueStore = {
  async getItem(key) {
    return globalThis.localStorage?.getItem(key) ?? null;
  },
  async setItem(key, value) {
    globalThis.localStorage?.setItem(key, value);
  },
  async removeItem(key) {
    globalThis.localStorage?.removeItem(key);
  },
};

/** Secure key-value storage that accepts values of any length. */
export const secureStorage: KeyValueStore =
  Platform.OS === 'web' ? browser : createChunkedStorage(native);
