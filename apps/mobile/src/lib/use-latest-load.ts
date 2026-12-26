import { createLatestLoad } from '@blueprint/client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { isOnline, onOnlineChange } from './network';

/**
 * Reads what a screen shows: whenever it comes to the front, when `read`
 * changes (another board), when the connection returns, and when the app is
 * opened again, as a new day, another device or an AI may have changed it.
 * Returns the reload, which never changes and always reads what is on screen
 * now. Behind another screen it reads nothing, and late answers are ignored.
 */
export function useLatestLoad<T>(
  read: (() => Promise<T>) | null,
  on: { loaded(value: T): void; failed(): void },
): () => Promise<void> {
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });
  const [loader] = useState(() =>
    createLatestLoad<T>({
      loaded: (value) => handlers.current.loaded(value),
      failed: () => handlers.current.failed(),
    }),
  );
  useFocusEffect(
    useCallback(() => {
      if (!read) return;
      void loader.open(read);
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'active') void loader.reload();
      });
      const stop = onOnlineChange(() => isOnline() && void loader.reload());
      return () => {
        app.remove();
        stop();
        loader.close();
      };
    }, [loader, read]),
  );
  return loader.reload;
}
