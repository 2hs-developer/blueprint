'use client';

import { deviceClock, type TodayApi } from '@blueprint/client';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { goalSaves, toggleGoal, type Completable, type SavesPage } from '../lib/goal-saves';

export type { Completable };

/**
 * Completing goals on a screen (see `toggleGoal`). The screen is read again
 * after every save of a goal, and shows its messages. `screenDay` is the
 * local date the screen was read for.
 */
export function useCompletion(
  today: TodayApi | null,
  reload: SavesPage['reload'],
  show: SavesPage['show'],
  screenDay: string | undefined,
) {
  useEffect(() => goalSaves.attach({ reload, show }), [reload, show]);
  const shown = useSyncExternalStore(goalSaves.subscribe, goalSaves.getShown, goalSaves.getShown);
  const pending = useMemo(() => {
    const done = new Map<string, boolean>();
    for (const [id, state] of shown) if (state.done !== undefined) done.set(id, state.done);
    return done;
  }, [shown]);

  const toggle = useCallback(
    (item: Completable, done: boolean) => {
      if (!today) return;
      const now = deviceClock().today;
      toggleGoal(goalSaves, today, item, done, { today: now, screen: screenDay ?? now });
    },
    [today, screenDay],
  );

  return { pending, shown, toggle };
}
