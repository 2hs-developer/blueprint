'use client';

import { useEffect, useState } from 'react';

/** How long a page may stay grey before it says that nothing comes. */
const SLOW_MS = 8000;
/** One wait often goes on in the next component: login, then the plan. */
const GAP_MS = 200;

let since: number | null = null;
let waiting = 0;
let ending: number | undefined;

/** True once the page has been waiting for long, whichever part of it waits. */
export function useSlow(): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    window.clearTimeout(ending);
    waiting += 1;
    since ??= Date.now();
    const timer = window.setTimeout(() => setSlow(true), Math.max(0, since + SLOW_MS - Date.now()));
    return () => {
      window.clearTimeout(timer);
      waiting -= 1;
      if (waiting > 0) return;
      ending = window.setTimeout(() => {
        since = null;
      }, GAP_MS);
    };
  }, []);
  return slow;
}
