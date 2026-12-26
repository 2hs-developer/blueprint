'use client';

import {
  deviceClock,
  goalSaves,
  toggleGoal,
  type Completable,
  type SavesPage,
} from '@blueprint/client';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import type { GoalChanges } from '../lib/offline';

export type { Completable };

/**
 * Completing goals on a screen (see `toggleGoal`). The screen is read again
 * after every save of a goal, and shows its messages. `screenDay` is the
 * local date the screen was read for.
 */
export function useCompletion(
  changes: GoalChanges | null,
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
      if (!changes) return;
      const now = deviceClock().today;
      toggleGoal(goalSaves, changes, item, done, { today: now, screen: screenDay ?? now });
    },
    [changes, screenDay],
  );

  return { pending, shown, toggle };
}
