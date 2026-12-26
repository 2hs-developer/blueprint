import type { SupabaseClient } from '@supabase/supabase-js';

const PAGE = 1000;

/**
 * How often each repeating item of a plan was done, all days together. A thin
 * adapter until packages/client has it (`HabitsApi.listCheckCounts(boardId)`).
 */
export async function listCheckCounts(
  client: SupabaseClient,
  boardId: string,
): Promise<ReadonlyMap<string, number>> {
  const counts = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from('habit_checks')
      .select('goal_node_id')
      .eq('board_id', boardId)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const { goal_node_id } of data as { goal_node_id: string }[]) {
      counts.set(goal_node_id, (counts.get(goal_node_id) ?? 0) + 1);
    }
    if (data.length < PAGE) return counts;
  }
}
