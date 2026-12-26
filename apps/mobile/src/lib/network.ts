import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';

let online = true;
const listeners = new Set<() => void>();

function update({ type }: Network.NetworkState) {
  // Only a clear "no connection" counts; an unknown type may well work.
  const next = type !== Network.NetworkStateType.NONE;
  if (next === online) return;
  online = next;
  listeners.forEach((listener) => listener());
}

Network.addNetworkStateListener(update);
void Network.getNetworkStateAsync()
  .then(update)
  .catch(() => undefined);

export const isOnline = () => online;

export function onOnlineChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** False while the device says it has no network. Phase 1 is online only. */
export const useOnline = () => useSyncExternalStore(onOnlineChange, isOnline, isOnline);
