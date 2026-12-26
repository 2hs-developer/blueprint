import {
  clockOfPlan,
  deviceClock,
  goalSaves,
  toggleGoal,
  type Completable,
  type SavesPage,
  type TodayApi,
} from '@blueprint/client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

type PlanDates = { period_start?: string | null };

/**
 * Completing goals on a screen (see `toggleGoal`). The screen in front is read
 * again after every save of a goal, and shows its messages. `day` is the date
 * the plan was read for (`HomeModel.day`), `board` the plan it is about: a plan
 * made after midnight is a day ahead of the device's clock until 4 a.m.
 */
export function useCompletion(
  today: TodayApi | null,
  reload: SavesPage['reload'],
  show: SavesPage['show'],
) {
  useFocusEffect(useCallback(() => goalSaves.attach({ reload, show }), [reload, show]));
  const shown = useSyncExternalStore(goalSaves.subscribe, goalSaves.getShown, goalSaves.getShown);
  const pending = useMemo(() => {
    const done = new Map<string, boolean>();
    for (const [id, state] of shown) if (state.done !== undefined) done.set(id, state.done);
    return done;
  }, [shown]);

  const toggle = useCallback(
    (item: Completable, done: boolean, plan: { day: string; board: PlanDates }) => {
      if (!today) return;
      const now = clockOfPlan(deviceClock(), plan.board).today;
      toggleGoal(goalSaves, today, item, done, { today: now, screen: plan.day });
    },
    [today],
  );

  return { pending, shown, toggle };
}
