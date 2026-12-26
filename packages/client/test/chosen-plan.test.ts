import { orderTodayItems } from '@blueprint/core';
import type { Board, GoalNode, GoalRepeatRule } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  buildHomeModel,
  clockOfPlan,
  createBoardsApi,
  createHabitsApi,
  createTodayApi,
  projectBoard,
  toReminderBoard,
  type BoardDetail,
  type HabitWeek,
  type HomeHabits,
  type TodayClock,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BOARD = uuid(1);
const USER = uuid(900);
/** A clock in Korea, as `deviceClock` makes it. */
const clockAt = (date: string, time: string, today = date): TodayClock => ({
  now: new Date(`${date}T${time}:00+09:00`).toISOString(),
  today,
  utcOffsetMinutes: 540,
  dayOffsetMinutes: 300,
});
const NOON = clockAt('2027-03-16', '12:00');

const goal = (n: number, parent: number | null, extra: Partial<GoalNode> = {}): GoalNode => ({
  id: uuid(n),
  user_id: USER,
  board_id: BOARD,
  parent_goal_id: parent === null ? null : uuid(parent),
  level: parent === null ? 'core' : parent === 10 ? 'sub' : 'action',
  title: `목표 ${n}`,
  memo: null,
  status: 'todo',
  progress_pct: 0,
  target_date: null,
  period: null,
  color: null,
  position_index: n % 10,
  created_at: '2027-03-15T03:00:00+00:00',
  updated_at: '2027-03-15T03:00:00+00:00',
  updated_by: 'user',
  ...extra,
});
const rule = (n: number, from: string, extra: Partial<GoalRepeatRule> = {}): GoalRepeatRule => ({
  id: uuid(3000 + n),
  user_id: USER,
  board_id: BOARD,
  goal_node_id: uuid(n),
  effective_from: from,
  kind: 'daily',
  weekdays: null,
  times_per_week: null,
  created_at: '2027-03-15T03:00:00+00:00',
  ...extra,
});

/** Six items chosen and one for later; no cells, as for areas below the board. */
function chosenPlan(start = '2027-03-16', created = '2027-03-15T03:00:00+00:00') {
  const board = {
    id: BOARD,
    user_id: USER,
    title: '2027 계획',
    year: 2027,
    period_start: start,
    period_end: '2027-12-31',
    theme_color: null,
    is_archived: false,
    created_at: created,
    updated_at: created,
  } as Board;
  const doing = { stage: 'doing' as const };
  const detail: BoardDetail = {
    board,
    views: [],
    goals: [
      goal(10, null),
      goal(11, 10),
      goal(12, 10),
      goal(21, 11, { ...doing, time_of_day: 'evening' }),
      goal(22, 11, { ...doing, time_of_day: 'morning' }),
      goal(23, 11, { ...doing, target_date: '2027-06-01' }),
      goal(24, 11, doing),
      goal(25, 11, doing),
      goal(31, 12, doing),
      goal(32, 12, { stage: 'later' }),
    ],
    cells: [],
  };
  const habits: HomeHabits = { rules: [rule(21, start), rule(22, start)], checks: [] };
  return { detail, habits };
}

describe('the clock of a plan', () => {
  it('has begun on its start date also before 4 a.m., and only that plan', () => {
    const night = clockAt('2027-03-16', '00:20', '2027-03-15');
    const plan = clockOfPlan(night, { period_start: '2027-03-16' });
    expect(plan).toMatchObject({ today: '2027-03-16', dayOffsetMinutes: 540 });
    expect(clockOfPlan(night, { period_start: '2027-03-17' })).toBe(night);
    expect(clockOfPlan(night, { period_start: '2027-03-01' })).toBe(night);
    expect(clockOfPlan(night, { period_start: null })).toBe(night);
  });
});

describe('the home of a chosen plan', () => {
  it('shows everything chosen, nothing for later, and what orders the day', () => {
    const { detail, habits } = chosenPlan();
    const home = buildHomeModel(detail, [], NOON, undefined, habits);
    expect(home).toMatchObject({ day: '2027-03-16', chosen: true, later_count: 1 });
    expect(home.starts_on).toBeNull();
    expect(home.picks).toHaveLength(6);
    expect(home.picks.some((pick) => pick.goal_id === uuid(32))).toBe(false);
    expect(home.picks.find((pick) => pick.goal_id === uuid(22))).toMatchObject({
      kind: 'habit',
      repeat: { kind: 'daily' },
      time_of_day: 'morning',
    });
    expect(home.picks.find((pick) => pick.goal_id === uuid(23))).toMatchObject({
      repeat: null,
      due_date: '2027-06-01',
    });
    const ordered = orderTodayItems(home.picks, home.day).groups.flatMap((group) => group.items);
    expect(ordered).toHaveLength(6);
    expect(ordered[0]!.goal_id).toBe(uuid(22));
  });

  it('leaves a plan from before as it was', () => {
    const { detail, habits } = chosenPlan();
    const old = {
      ...detail,
      board: { ...detail.board, period_start: null },
      goals: detail.goals.map(({ stage: _stage, ...rest }) => rest as GoalNode),
    };
    const home = buildHomeModel(old, [], NOON, 4, habits);
    expect(home).toMatchObject({ chosen: false, later_count: 0, starts_on: null });
    expect(home.picks.length).toBeLessThanOrEqual(4);
  });

  it('offers the first day’s habits on the evening before', () => {
    const { detail, habits } = chosenPlan('2027-03-17', '2027-03-16T10:00:00+00:00');
    const home = buildHomeModel(detail, [], clockAt('2027-03-16', '21:00'), undefined, habits);
    expect(home).toMatchObject({ day: '2027-03-16', starts_on: '2027-03-17' });
    expect(home.picks.find((pick) => pick.goal_id === uuid(21))).toMatchObject({
      kind: 'habit',
      done: false,
      repeat: { kind: 'daily' },
    });
  });

  it('counts written items only, and reminds of nothing put off', () => {
    const { detail, habits } = chosenPlan();
    const done = {
      ...detail,
      goals: detail.goals.map((row) =>
        row.id === uuid(31) ? { ...row, status: 'done' as const, progress_pct: 100 } : row,
      ),
    };
    const list = projectBoard(done, 'task_list');
    if (list.format !== 'task_list') throw new Error(list.format);
    // One of seven items.
    expect(list.projection.achievement_pct).toBe(14);
    const reminded = toReminderBoard({ detail, logs: [], week: habits as HabitWeek }).goals;
    expect(reminded.map((row) => row.id)).not.toContain(uuid(32));
    expect(reminded).toHaveLength(detail.goals.length - 1);
  });
});

describe('items without a mandalart cell', () => {
  function served(week: string[] = []) {
    const { detail } = chosenPlan('2027-03-15', '2027-03-14T16:00:00+00:00');
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const tables: Record<string, unknown> = {
      boards: detail.board,
      goal_nodes: detail.goals,
    };
    const client = {
      from: (table: string) => {
        const result = { data: tables[table] ?? [], error: null };
        const chain: Record<string, unknown> = {
          gte: (column: string, value: string) => {
            if (column === 'check_date') week.push(value);
            return chain;
          },
          maybeSingle: async () => result,
          then: (resolve: (value: unknown) => unknown) => resolve(result),
        };
        for (const method of ['select', 'eq', 'lte', 'order', 'limit']) chain[method] = () => chain;
        return chain;
      },
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return { data: fn === 'update_item_progress' ? detail.goals[5] : [], error: null };
      },
    } as unknown as SupabaseClient;
    const today = createTodayApi(
      client,
      createBoardsApi(client, 'web'),
      createHabitsApi(client, 'web'),
    );
    return { today, calls };
  }

  it('writes them by goal id', async () => {
    const { today, calls } = served();
    await today.completeGoal({ kind: 'goal', goal_id: uuid(23), cell_id: null }, NOON);
    await today.addProgress({
      goal_id: uuid(23),
      cell_id: null,
      progress_pct: 20,
      can_add_progress: true,
    });
    expect(calls).toMatchObject([
      { fn: 'update_item_progress', args: { p_goal_id: uuid(23), p_status: 'done' } },
      { fn: 'update_item_progress', args: { p_goal_id: uuid(23), p_progress_pct: 30 } },
    ]);
  });

  it('reads the next week for a plan made in the night to Monday', async () => {
    const weeks: string[] = [];
    const night = clockAt('2027-03-15', '01:00', '2027-03-14');
    const home = await served(weeks).today.openHome(BOARD, night);
    expect(weeks).toEqual(['2027-03-08', '2027-03-15']);
    expect(home!.model.day).toBe('2027-03-15');
  });
});
