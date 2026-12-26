import { habitDays, habitPeriod, habitProgress } from '@blueprint/core';
import type { GoalNode, GoalRepeatRule, HabitCheck } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { AppError, createHabitsApi, deviceClock } from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2027-01-04T09:00:00+09:00';
const USER = uuid(900);
const BOARD = uuid(1);
const GOAL = uuid(21);

const goalNode: GoalNode = {
  id: GOAL,
  user_id: USER,
  board_id: BOARD,
  parent_goal_id: uuid(11),
  level: 'action',
  title: '주 3회 달리기',
  memo: null,
  status: 'in_progress',
  progress_pct: 1,
  target_date: null,
  period: null,
  color: null,
  position_index: 0,
  created_at: NOW,
  updated_at: NOW,
  updated_by: 'user',
};

const ruleRow: GoalRepeatRule = {
  id: uuid(31),
  user_id: USER,
  board_id: BOARD,
  goal_node_id: GOAL,
  effective_from: '2027-01-04',
  kind: 'weekly_count',
  weekdays: null,
  times_per_week: 3,
  created_at: NOW,
};

const checkRow = (n: number, date: string): HabitCheck => ({
  id: uuid(n),
  user_id: USER,
  board_id: BOARD,
  goal_node_id: GOAL,
  check_date: date,
  source: 'web',
  created_at: NOW,
});

function fake(results: Record<string, unknown> = {}) {
  const calls: { target: string; method: string; args: unknown[] }[] = [];
  const builder = (table: string) => {
    const result = results[table] ?? { data: [], error: null };
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'gte', 'lte', 'order']) {
      chain[method] = (...args: unknown[]) => {
        calls.push({ target: table, method, args });
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
    return chain;
  };
  const client = {
    from: builder,
    rpc: async (fn: string, args: unknown) => {
      calls.push({ target: fn, method: 'rpc', args: [args] });
      return results[fn] ?? { data: goalNode, error: null };
    },
  };
  return { api: createHabitsApi(client as unknown as SupabaseClient, 'web'), calls };
}

describe('habits api', () => {
  it('sets a repeat rule through the database function, from a local date', async () => {
    const { api, calls } = fake();
    expect(
      await api.setRepeat(GOAL, { kind: 'weekly_count', times_per_week: 3 }, '2027-01-04'),
    ).toEqual(goalNode);
    await api.setRepeat(GOAL, { kind: 'weekdays', weekdays: [1, 3, 5] }, '2027-02-01');
    await api.setRepeat(GOAL, { kind: 'daily' }, '2027-03-01');
    expect(calls).toEqual([
      {
        target: 'set_goal_repeat',
        method: 'rpc',
        args: [
          {
            p_goal_id: GOAL,
            p_rule: { kind: 'weekly_count', times_per_week: 3 },
            p_effective_from: '2027-01-04',
            p_source: 'web',
          },
        ],
      },
      {
        target: 'set_goal_repeat',
        method: 'rpc',
        args: [
          {
            p_goal_id: GOAL,
            p_rule: { kind: 'weekdays', weekdays: [1, 3, 5] },
            p_effective_from: '2027-02-01',
            p_source: 'web',
          },
        ],
      },
      {
        target: 'set_goal_repeat',
        method: 'rpc',
        args: [
          {
            p_goal_id: GOAL,
            p_rule: { kind: 'daily' },
            p_effective_from: '2027-03-01',
            p_source: 'web',
          },
        ],
      },
    ]);
  });

  it('clears the rule from the day of the plan, else of the device, never a UTC date', async () => {
    const { api, calls } = fake();
    await api.clearRepeat(GOAL, '2027-01-05');
    await api.clearRepeat(GOAL);
    const rule = { p_goal_id: GOAL, p_rule: null, p_source: 'web' };
    expect(calls.map((call) => call.args[0])).toEqual([
      { ...rule, p_effective_from: '2027-01-05' },
      { ...rule, p_effective_from: deviceClock().today },
    ]);
    expect(() => api.clearRepeat(GOAL, 'today')).toThrow(AppError);
  });

  it('counts all checks of a board, page by page', async () => {
    const rows = Array.from({ length: 1001 }, (_, n) => ({ goal_node_id: n % 2 ? 'a' : 'b' }));
    const ranges: number[][] = [];
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order']) chain[method] = () => chain;
    chain.range = async (from: number, to: number) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    };
    const api = createHabitsApi({ from: () => chain } as unknown as SupabaseClient, 'app');
    expect(await api.listCheckCounts(BOARD)).toEqual(
      new Map([
        ['b', 501],
        ['a', 500],
      ]),
    );
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('checks and unchecks a date and returns the recalculated goal', async () => {
    const updated = { ...goalNode, progress_pct: 2 };
    const { api, calls } = fake({ set_habit_check: { data: updated, error: null } });
    expect((await api.check(GOAL, '2027-01-06')).progress_pct).toBe(2);
    await api.uncheck(GOAL, '2027-01-06');
    expect(calls.map((call) => call.args[0])).toEqual([
      { p_goal_id: GOAL, p_date: '2027-01-06', p_checked: true, p_source: 'web' },
      { p_goal_id: GOAL, p_date: '2027-01-06', p_checked: false, p_source: 'web' },
    ]);
  });

  it('refuses bad rules and dates before calling the server', async () => {
    const { api, calls } = fake();
    const attempts = [
      () => api.setRepeat(GOAL, { kind: 'weekdays', weekdays: [] }, '2027-01-04'),
      () => api.setRepeat(GOAL, { kind: 'weekdays', weekdays: [1, 1] }, '2027-01-04'),
      () => api.setRepeat(GOAL, { kind: 'weekdays', weekdays: [0] }, '2027-01-04'),
      () => api.setRepeat(GOAL, { kind: 'weekly_count', times_per_week: 8 }, '2027-01-04'),
      () => api.setRepeat(GOAL, { kind: 'daily' }, '2027-01-04T00:00:00Z'),
      () => api.check(GOAL, '2027/01/04'),
      () => api.uncheck(GOAL, ''),
      () => api.listWeek(BOARD, 'today'),
    ];
    for (const attempt of attempts) {
      let caught: unknown;
      try {
        await attempt();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).code).toBe('invalid_input');
    }
    expect(calls).toEqual([]);
  });

  it('maps server errors to messages the screens can show', async () => {
    const failing = (message: string) =>
      fake({ set_habit_check: { data: null, error: { message } } }).api.check(GOAL, '2027-01-06');
    await expect(failing('goal_not_found: no such goal')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(failing('invalid_date: outside the period of this habit')).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(failing('not_a_habit: set a repeat rule first')).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(failing('TypeError: Failed to fetch')).rejects.toMatchObject({ code: 'offline' });
    const locked = fake({
      set_goal_repeat: { data: null, error: { message: 'invalid_repeat: kind is daily' } },
    });
    await expect(locked.api.setRepeat(GOAL, { kind: 'daily' }, '2027-01-04')).rejects.toMatchObject(
      {
        code: 'invalid_input',
      },
    );
  });

  it('reads the Monday-Sunday week that holds the date for a board', async () => {
    const checks = [checkRow(41, '2027-01-04'), checkRow(42, '2027-01-06')];
    const { api, calls } = fake({
      goal_repeat_rules: { data: [ruleRow], error: null },
      habit_checks: { data: checks, error: null },
    });
    // Sunday 10 January belongs to the week that starts on Monday 4.
    const week = await api.listWeek(BOARD, '2027-01-10');
    expect(week.dates).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ]);
    expect(week.rules).toEqual([ruleRow]);
    expect(week.checks).toEqual(checks);
    const filters = calls.filter((call) => call.target === 'habit_checks');
    expect(filters).toContainEqual({
      target: 'habit_checks',
      method: 'eq',
      args: ['board_id', BOARD],
    });
    expect(filters).toContainEqual({
      target: 'habit_checks',
      method: 'gte',
      args: ['check_date', '2027-01-04'],
    });
    expect(filters).toContainEqual({
      target: 'habit_checks',
      method: 'lte',
      args: ['check_date', '2027-01-10'],
    });
    expect(calls).toContainEqual({
      target: 'goal_repeat_rules',
      method: 'eq',
      args: ['board_id', BOARD],
    });

    // What a week row shows comes from packages/core.
    const period = habitPeriod(week.rules, { year: 2027, period_end: null })!;
    const dates = week.checks.map((check) => check.check_date);
    const row = habitDays(week.rules, period, dates, week.dates);
    expect(row.map((day) => (day.checked ? 'x' : day.due ? 'o' : '-')).join('')).toBe('xoxoooo');
    expect(row[1]).toMatchObject({ week_done: 2, week_target: 3 });
  });

  it('reads one goal with all its rules and checks for progress and streaks', async () => {
    const checks = [checkRow(41, '2027-01-04'), checkRow(42, '2027-01-06')];
    const { api, calls } = fake({
      goal_repeat_rules: { data: [ruleRow], error: null },
      habit_checks: { data: checks, error: null },
    });
    const habit = await api.getHabit(GOAL);
    expect(calls).toContainEqual({
      target: 'habit_checks',
      method: 'eq',
      args: ['goal_node_id', GOAL],
    });
    const period = habitPeriod(habit.rules, { year: 2027, period_end: null })!;
    expect(
      habitProgress(
        habit.rules,
        period,
        habit.checks.map((check) => check.check_date),
      ),
    ).toMatchObject({ planned: 156, done: 2, progress_pct: 1 });
  });

  it('surfaces read failures and rows that do not match the schema', async () => {
    const offline = fake({
      habit_checks: { data: null, error: { message: 'Failed to fetch' } },
    });
    await expect(offline.api.listWeek(BOARD, '2027-01-04')).rejects.toMatchObject({
      code: 'offline',
    });
    const broken = fake({
      goal_repeat_rules: { data: [{ ...ruleRow, kind: 'monthly' }], error: null },
    });
    await expect(broken.api.getHabit(GOAL)).rejects.toThrow();
  });
});
