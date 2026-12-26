import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Escape in the browser preview; the last one added answers, as on Android. */
const escapes: (() => void)[] = [];
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  // Captured, because a text field keeps its keys to itself.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') escapes.at(-1)?.();
    },
    true,
  );
}

function listen(handler: () => void) {
  if (Platform.OS === 'web') {
    escapes.push(handler);
    return () => void escapes.splice(escapes.indexOf(handler), 1);
  }
  const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
    handler();
    return true;
  });
  return () => subscription.remove();
}

/**
 * The Android back button, while `active` and the screen is in front. What
 * became active last answers first: a sheet before the screen below it.
 */
export function useBack(active: boolean, handler: () => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useFocusEffect(
    useCallback(() => (active ? listen(() => latest.current()) : undefined), [active]),
  );
}
