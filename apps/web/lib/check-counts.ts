'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

/**
 * How many days each thing was done on, since it began. The plan that is read
 * holds this week's checks only, so this asks the server, one small count for
 * each. Belongs in packages/client next to `readPlan`; then this file can go.
 */
export function useCheckCounts(
  client: SupabaseClient | null,
  /** The goals that repeat and are shown. */
  goalIds: readonly string[],
  /** Changes whenever the plan was read again. */
  version: unknown,
): ReadonlyMap<string, number> {
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const wanted = goalIds.join();
  useEffect(() => {
    if (!client || !wanted || !navigator.onLine) return;
    let current = true;
    void Promise.all(
      wanted.split(',').map(async (id) => {
        const { count, error } = await client
          .from('habit_checks')
          .select('goal_node_id', { count: 'exact', head: true })
          .eq('goal_node_id', id);
        return error || count === null ? null : ([id, count] as const);
      }),
    ).then(
      (read) => {
        if (current) setCounts(new Map(read.filter((entry) => entry !== null)));
      },
      // The percents say it too: without an answer there is no number of days.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [client, wanted, version]);
  return counts;
}
