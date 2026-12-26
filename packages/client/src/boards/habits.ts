import { weekDates } from '@blueprint/core';
import {
  GoalNodeSchema,
  GoalRepeatRuleSchema,
  HabitCheckSchema,
  RepeatRuleInputSchema,
  type GoalNode,
  type GoalRepeatRule,
  type HabitCheck,
  type RepeatRuleInput,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import { changeIdArg, type ChangeOptions } from '../change-id.js';
import { deviceClock } from '../today/clock.js';
import type { ClientSource } from './api.js';

/** One week of a board's habits: what a routine table or a week row needs. */
export interface HabitWeek {
  /** Monday to Sunday, local dates. */
  dates: string[];
  /** Every rule version of the board's habit goals, oldest first. */
  rules: GoalRepeatRule[];
  /** The checks that fall in this week. */
  checks: HabitCheck[];
}

/** Rows of one answer; the server gives no more at a time. */
const COUNT_PAGE = 1000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function localDate(value: string): string {
  if (!DATE_PATTERN.test(value)) throw new AppError('invalid_input');
  return value;
}

/**
 * Habit data access shared by web and mobile (issue #10, REQ-17).
 *
 * Goals are addressed by goal id, not by cell: a habit belongs to the Goal
 * Graph and looks the same from every view. Dates are the user's local
 * calendar dates (`YYYY-MM-DD`); the caller decides what "today" is.
 *
 * Every write goes through a database function that recalculates the goal,
 * its parents and the mandalart cell, and returns the updated goal. Pure
 * calculations (progress preview, streaks, what is due) live in
 * `@blueprint/core` (`habitProgress`, `habitStreak`, `habitDay`).
 */
export function createHabitsApi(client: SupabaseClient, source: ClientSource) {
  async function rpc(fn: string, args: Record<string, unknown>): Promise<GoalNode> {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw toAppError(error);
    return GoalNodeSchema.parse(data);
  }

  const setCheck = (goalId: string, date: string, checked: boolean, options: ChangeOptions) =>
    rpc('set_habit_check', {
      p_goal_id: goalId,
      p_date: localDate(date),
      p_checked: checked,
      p_source: source,
      ...changeIdArg(options),
    });

  return {
    /**
     * Makes the goal repeat from `from` on (usually today). Earlier weeks keep
     * the rule they had. From then on the goal's progress comes from its
     * checks, so a value typed in before is replaced.
     */
    setRepeat(goalId: string, rule: RepeatRuleInput, from: string): Promise<GoalNode> {
      const parsed = RepeatRuleInputSchema.safeParse(rule);
      if (!parsed.success) throw new AppError('invalid_input');
      return rpc('set_goal_repeat', {
        p_goal_id: goalId,
        p_rule: parsed.data,
        p_effective_from: localDate(from),
        p_source: source,
      });
    },

    /**
     * Stops repeating. The goal keeps its value and takes direct input again.
     * `from`: the first day without it, `repeatFrom(board)`. Left out: this
     * device's day, which ends at 4 a.m., never the server's UTC date.
     */
    clearRepeat(goalId: string, from: string = deviceClock().today): Promise<GoalNode> {
      return rpc('set_goal_repeat', {
        p_goal_id: goalId,
        p_rule: null,
        p_effective_from: localDate(from),
        p_source: source,
      });
    },

    /** Marks a date done. Doing it twice is the same as once. */
    check(goalId: string, date: string, options: ChangeOptions = {}): Promise<GoalNode> {
      return setCheck(goalId, date, true, options);
    },

    uncheck(goalId: string, date: string, options: ChangeOptions = {}): Promise<GoalNode> {
      return setCheck(goalId, date, false, options);
    },

    /** Rules and checks of a board for the Monday-Sunday week that holds `date`. */
    async listWeek(boardId: string, date: string): Promise<HabitWeek> {
      const dates = weekDates(localDate(date));
      const [rules, checks] = await Promise.all([
        client
          .from('goal_repeat_rules')
          .select('*')
          .eq('board_id', boardId)
          .order('effective_from'),
        client
          .from('habit_checks')
          .select('*')
          .eq('board_id', boardId)
          .gte('check_date', dates[0])
          .lte('check_date', dates[6])
          .order('check_date'),
      ]);
      if (rules.error) throw toAppError(rules.error);
      if (checks.error) throw toAppError(checks.error);
      return {
        dates,
        rules: GoalRepeatRuleSchema.array().parse(rules.data ?? []),
        checks: HabitCheckSchema.array().parse(checks.data ?? []),
      };
    },

    /** On how many days each repeating goal of a board was done, since it began. */
    async listCheckCounts(boardId: string): Promise<ReadonlyMap<string, number>> {
      const counts = new Map<string, number>();
      for (let from = 0; ; from += COUNT_PAGE) {
        const { data, error } = await client
          .from('habit_checks')
          .select('goal_node_id')
          .eq('board_id', boardId)
          .order('id')
          .range(from, from + COUNT_PAGE - 1);
        if (error) throw toAppError(error);
        const rows = (data ?? []) as { goal_node_id: string }[];
        for (const { goal_node_id } of rows) {
          counts.set(goal_node_id, (counts.get(goal_node_id) ?? 0) + 1);
        }
        if (rows.length < COUNT_PAGE) return counts;
      }
    },

    /** Every rule version and check of one goal: what progress and streaks need. */
    async getHabit(goalId: string): Promise<{ rules: GoalRepeatRule[]; checks: HabitCheck[] }> {
      const [rules, checks] = await Promise.all([
        client
          .from('goal_repeat_rules')
          .select('*')
          .eq('goal_node_id', goalId)
          .order('effective_from'),
        client.from('habit_checks').select('*').eq('goal_node_id', goalId).order('check_date'),
      ]);
      if (rules.error) throw toAppError(rules.error);
      if (checks.error) throw toAppError(checks.error);
      return {
        rules: GoalRepeatRuleSchema.array().parse(rules.data ?? []),
        checks: HabitCheckSchema.array().parse(checks.data ?? []),
      };
    },
  };
}

export type HabitsApi = ReturnType<typeof createHabitsApi>;
