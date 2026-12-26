'use client';

import { COPY, deviceClock, type HomePick, type TodayApi } from '@blueprint/client';
import { useCallback, useRef, useState } from 'react';
import type { ToastAction } from './ui';

export type Completable = Pick<HomePick, 'kind' | 'goal_id' | 'cell_id'>;

/**
 * One tap completes (or takes back) a goal or today's check of a habit. The
 * screen changes at once; the save follows, and is undone on screen when it
 * fails. Taps on the same goal are saved in the order they were made.
 */
export function useCompletion(
  today: TodayApi | null,
  reload: () => Promise<void>,
  show: (message: string, action?: ToastAction) => void,
) {
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map());
  const jobs = useRef(new Map<string, Promise<boolean>>());

  const toggle = useCallback(
    (item: Completable, done: boolean) => {
      if (!today) return;
      const run = (target: boolean, message: string, undo: boolean) => {
        const id = item.goal_id;
        setPending((current) => new Map(current).set(id, target));
        const before = jobs.current.get(id) ?? Promise.resolve(true);
        const job: Promise<boolean> = before.then(async (saved) => {
          // The tap this one builds on was not saved, so there is nothing to change.
          if (!saved) return false;
          const clock = deviceClock();
          try {
            if (target) await today.completeGoal(item, clock);
            else await today.uncompleteGoal(item, clock);
            return true;
          } catch {
            show(COPY.toast.saveFailed);
            return false;
          }
        });
        jobs.current.set(id, job);
        show(
          message,
          undo
            ? { label: COPY.common.undo, run: () => run(!target, COPY.toast.undone, false) }
            : undefined,
        );
        void job.then(reload).finally(() => {
          // A newer tap on the same goal keeps its own state on screen.
          if (jobs.current.get(id) !== job) return;
          jobs.current.delete(id);
          setPending((current) => {
            const next = new Map(current);
            next.delete(id);
            return next;
          });
        });
      };
      const habit = item.kind === 'habit';
      if (done) run(true, habit ? COPY.toast.habitDone : COPY.toast.completed, true);
      else run(false, habit ? COPY.toast.habitUndone : COPY.toast.uncompleted, false);
    },
    [today, reload, show],
  );

  return { pending, toggle };
}
