import { GoalNodeSchema, ProgressLogSchema, type ProgressSource } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import type { TodayClock } from '../today/model.js';

/** Where a one-tap answer came from; agents have their own tools. */
export type QuickActionSource = Exclude<ProgressSource, 'mcp'>;

/** How many recent logs are searched for the completion to undo (notes come between). */
const UNDO_LOG_LIMIT = 10;

/**
 * One-tap writes from a widget or a notification, addressed by goal id only.
 *
 * They use the same database functions as the screens: `update_progress` for
 * a goal and `set_habit_check` for a habit. The goal is read again first,
 * because what the user tapped may be hours old. Repeating an action that
 * already happened changes nothing.
 */
export function createQuickActions(client: SupabaseClient, source: QuickActionSource) {
  async function read(goalId: string) {
    const [goal, cell, rules, children] = await Promise.all([
      client.from('goal_nodes').select('*').eq('id', goalId).maybeSingle(),
      client.from('cells').select('id').eq('goal_node_id', goalId).maybeSingle(),
      client.from('goal_repeat_rules').select('id').eq('goal_node_id', goalId).limit(1),
      client.from('goal_nodes').select('id').eq('parent_goal_id', goalId).limit(1),
    ]);
    for (const { error } of [goal, cell, rules, children]) if (error) throw toAppError(error);
    if (!goal.data) throw new AppError('not_found');
    const row = GoalNodeSchema.parse(goal.data);
    return {
      goal: row,
      cellId: (cell.data as { id: string } | null)?.id ?? null,
      habit: (rules.data ?? []).length > 0,
      derived: (children.data ?? []).length > 0,
      done: row.status === 'done' || row.progress_pct >= 100,
    };
  }

  async function rpc(fn: string, args: Record<string, unknown>): Promise<void> {
    const { error } = await client.rpc(fn, args);
    if (error) throw toAppError(error);
  }

  const setHabit = (goalId: string, date: string, checked: boolean) =>
    rpc('set_habit_check', {
      p_goal_id: goalId,
      p_date: date,
      p_checked: checked,
      p_source: source,
    });

  /** The cell of a goal whose progress may be set directly. */
  function writableCell(target: Awaited<ReturnType<typeof read>>): string {
    if (target.derived) {
      throw new AppError('invalid_input', '아래 목표를 완료하면 자동으로 채워져요.');
    }
    if (target.cellId === null) throw new AppError('invalid_input');
    return target.cellId;
  }

  return {
    /** "완료": a goal goes to 100%, a habit gets today's date checked. */
    async complete(goalId: string, clock: Pick<TodayClock, 'today'>): Promise<void> {
      const target = await read(goalId);
      if (target.habit) return setHabit(goalId, clock.today, true);
      const cellId = writableCell(target);
      if (target.done) return;
      await rpc('update_progress', { p_cell_id: cellId, p_status: 'done', p_source: source });
    },

    /**
     * Takes "완료" back: a habit's check of today is removed, a goal returns
     * to the progress it had before it was completed. The write is logged as
     * an undo.
     */
    async undoComplete(goalId: string, clock: Pick<TodayClock, 'today'>): Promise<void> {
      const target = await read(goalId);
      if (target.habit) return setHabit(goalId, clock.today, false);
      const cellId = writableCell(target);
      if (!target.done) return;
      const { data, error } = await client
        .from('progress_logs')
        .select('*')
        .eq('goal_node_id', goalId)
        .order('logged_at', { ascending: false })
        .limit(UNDO_LOG_LIMIT);
      if (error) throw toAppError(error);
      const change = ProgressLogSchema.array()
        .parse(data ?? [])
        .find((log) => log.previous_pct !== log.new_pct);
      if (!change || change.new_pct < 100 || change.is_undo) {
        throw new AppError('invalid_input', '그 뒤에 다시 바뀌어서 되돌릴 수 없어요.');
      }
      await rpc('update_progress', {
        p_cell_id: cellId,
        p_progress_pct: change.previous_pct,
        ...(change.previous_pct === 0 ? { p_status: 'todo' } : {}),
        p_source: source,
        p_is_undo: true,
      });
    },

    /**
     * "할게요": a goal that has not been started becomes "in progress". A
     * habit, a goal calculated from others and a finished goal stay as they are.
     */
    async start(goalId: string): Promise<void> {
      const target = await read(goalId);
      if (target.habit || target.derived || target.goal.status !== 'todo') return;
      await rpc('update_progress', {
        p_cell_id: writableCell(target),
        p_status: 'in_progress',
        p_source: source,
      });
    },
  };
}

export type QuickActions = ReturnType<typeof createQuickActions>;
