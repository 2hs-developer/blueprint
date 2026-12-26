'use client';

import { createLatestLoad } from '@blueprint/client';
import { useEffect, useRef, useState } from 'react';
import { READ_AGAIN } from './offline';

/**
 * Reads what a screen shows: at first, whenever `read` changes (another
 * board), when the connection goes or returns, when waiting changes were
 * sent, and when the user comes back to the tab, as a new day, another device
 * or an AI may have changed it. Returns the reload, which never changes and
 * always reads what is on screen now.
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
  useEffect(() => {
    if (!read) return;
    void loader.open(read);
    const onVisible = () => document.visibilityState === 'visible' && void loader.reload();
    const onChange = () => void loader.reload();
    const events = ['online', 'offline', READ_AGAIN];
    document.addEventListener('visibilitychange', onVisible);
    for (const event of events) window.addEventListener(event, onChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      for (const event of events) window.removeEventListener(event, onChange);
      loader.close();
    };
  }, [loader, read]);
  return loader.reload;
}
