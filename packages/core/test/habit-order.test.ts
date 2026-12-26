import type { GoalNode } from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  habitDay,
  isoWeekday,
  pickTodayGoals,
  rankHabits,
  summarizeActivity,
  summarizeHabits,
  weekStart,
  type HabitRule,
  type TodayLog,
} from '../src/index.js';
import { goal, resetIds } from './helpers.js';

beforeEach(resetIds);

const KST = 540;
const BOARD = { year: 2027, period_end: null };
const MONDAY = '2027-03-01';
const at = (date: string, time = '12:00:00') => `${date}T${time}+09:00`;

type Repeat = Pick<HabitRule, 'kind'> & Partial<HabitRule>;
const daily: Repeat = { kind: 'daily' };
const on = (...weekdays: number[]): Repeat => ({ kind: 'weekdays', weekdays });
const weekly = (times_per_week: number): Repeat => ({ kind: 'weekly_count', times_per_week });

/** One habit per area, so the area cap does not hide the order. */
function setup(repeats: Repeat[], ordinary: Partial<GoalNode>[] = [], areas = repeats.length) {
  const core = goal('core', null);
  const subs = Array.from({ length: areas }, () => goal('sub', core));
  const habits = repeats.map((_, index) => goal('action', subs[index % areas]!));
  const others = ordinary.map((overrides, index) =>
    goal('action', subs[index % areas]!, overrides),
  );
  const rules = repeats.map((repeat, index) => ({
    weekdays: null,
    times_per_week: null,
    effective_from: MONDAY,
    ...repeat,
    goal_node_id: habits[index]!.id,
  }));
  return { goals: [core, ...subs, ...habits, ...others], habits, others, rules };
}
type Setup = ReturnType<typeof setup>;
type Check = { goal_node_id: string; check_date: string };

const checkLog = (target: GoalNode, date: string, logged = at(date), checked = true): TodayLog => ({
  goal_node_id: target.id,
  previous_pct: 1,
  new_pct: 1,
  logged_at: logged,
  habit_date: date,
  habit_checked: checked,
});

function list(
  { goals, rules }: Setup,
  today: string,
  logs: TodayLog[],
  checks: Check[],
  limit = 4,
) {
  return pickTodayGoals({
    goals,
    activity: summarizeActivity(logs, today, KST),
    today,
    utcOffsetMinutes: KST,
    habits: summarizeHabits(rules, checks, BOARD, today),
    habitRanks: rankHabits(rules, checks, BOARD, logs, today, KST),
    limit,
  });
}
const ids = (result: ReturnType<typeof list>) => result.picks.map((pick) => pick.goal.id);
const check = (target: GoalNode, check_date: string): Check => ({
  goal_node_id: target.id,
  check_date,
});

describe('order among habits', () => {
  it('puts fixed weekdays first, then tight weeks, then the longest unchecked', () => {
    // Saturday 6 March: two days left in the week.
    const today = '2027-03-06';
    const plan = setup([
      daily,
      daily,
      weekly(1),
      weekly(2),
      weekly(3),
      on(6),
      on(1, 2, 3, 4, 5, 6, 7),
    ]);
    const [recent, old, one, two, met, saturday, everyDay] = plan.habits as [
      GoalNode,
      GoalNode,
      GoalNode,
      GoalNode,
      GoalNode,
      GoalNode,
      GoalNode,
    ];
    const checks = [
      check(recent, '2027-03-05'),
      check(old, '2027-03-02'),
      check(everyDay, '2027-03-03'),
      ...['2027-03-01', '2027-03-02', '2027-03-03'].map((date) => check(met, date)),
    ];
    // Spare days: `two` 0, `one` 1. All seven weekdays is the same as daily.
    expect(ids(list(plan, today, [], checks, 10))).toEqual([
      saturday.id,
      two.id,
      one.id,
      old.id,
      everyDay.id,
      recent.id,
    ]);
    // On Monday nothing is tight: never checked ones in board order.
    expect(ids(list(plan, MONDAY, [], [], 10))).toEqual(
      [recent, old, one, two, met, everyDay].map((item) => item.id),
    );
  });

  it('reads the last check of an earlier week from the logs', () => {
    const plan = setup([daily, daily, daily]);
    const [first, second, third] = plan.habits as [GoalNode, GoalNode, GoalNode];
    const logs = [checkLog(first, '2027-03-07'), checkLog(second, '2027-03-04')];
    expect(ids(list(plan, '2027-03-08', logs, []))).toEqual([third.id, second.id, first.id]);
  });

  it('ignores a check of this week that was taken back', () => {
    const plan = setup([daily, daily]);
    const [first, second] = plan.habits as [GoalNode, GoalNode];
    const logs = [checkLog(first, '2027-03-02')];
    expect(ids(list(plan, '2027-03-03', logs, [check(second, '2027-03-01')]))).toEqual([
      first.id,
      second.id,
    ]);
  });

  it('keeps the order all day, also when an earlier date is checked or unchecked', () => {
    const today = '2027-03-06';
    const plan = setup([daily, daily, weekly(2), weekly(1), daily], [{}], 5);
    const [a, b, c, d, e] = plan.habits as [GoalNode, GoalNode, GoalNode, GoalNode, GoalNode];
    const before = [check(a, '2027-03-04'), check(b, '2027-03-02'), check(e, '2027-03-03')];
    const morning = list(plan, today, [], before, 6);
    const now = (time: string) => at(today, time);
    const logs = [
      checkLog(c, today, now('08:00:00')),
      checkLog(b, '2027-03-05', now('08:01:00')),
      checkLog(e, '2027-03-03', now('08:02:00'), false),
      checkLog(a, today, now('08:03:00')),
      checkLog(a, today, now('08:04:00'), false),
    ];
    const after = [
      check(a, '2027-03-04'),
      check(b, '2027-03-02'),
      check(b, '2027-03-05'),
      check(c, today),
    ];
    const evening = list(plan, today, logs, after, 6);
    expect(ids(evening)).toEqual(ids(morning));
    expect(ids(morning).slice(0, 5)).toEqual([c.id, d.id, b.id, e.id, a.id]);
    expect(evening.picks[0]!.done_today).toBe(true);
  });

  it('leaves goals with a date where they were', () => {
    const today = '2027-03-07';
    const plan = setup(
      [daily, on(7)],
      [{ target_date: today }, { target_date: '2027-03-05' }, { target_date: '2027-03-08' }],
    );
    const [everyDay, sunday] = plan.habits as [GoalNode, GoalNode];
    const [dueToday, overdue, tomorrow] = plan.others as [GoalNode, GoalNode, GoalNode];
    // Board order: daily, due today, (area 2) Sunday. The habits swap places.
    expect(ids(list(plan, today, [], [], 5))).toEqual([
      overdue.id,
      sunday.id,
      dueToday.id,
      everyDay.id,
      tomorrow.id,
    ]);
  });

  it('counts the due habits that are not shown, checked ones left out', () => {
    const plan = setup(
      Array.from({ length: 7 }, () => daily),
      [{}],
    );
    expect(list(plan, MONDAY, [], [])).toMatchObject({ due_habits_not_shown: 4 });
    const [first, , , , , , last] = plan.habits as GoalNode[];
    const logs = [first!, last!].map((item) => checkLog(item, MONDAY));
    const checks = [check(first!, MONDAY), check(last!, MONDAY)];
    // `first` is shown and done, `last` is not shown but done.
    expect(list(plan, MONDAY, logs, checks).due_habits_not_shown).toBe(3);
    expect(list(plan, MONDAY, [], [], 20).due_habits_not_shown).toBe(0);
  });
});

describe('two weeks with 14 habits', () => {
  it('shows every habit, and the Sunday one on Sunday', () => {
    const plan = setup(
      [
        daily,
        daily,
        daily,
        daily,
        daily,
        daily,
        weekly(3),
        weekly(3),
        weekly(2),
        weekly(2),
        weekly(1),
        weekly(1),
        on(2, 4),
        on(7),
      ],
      [{}, {}, { progress_pct: 30 }],
      8,
    );
    const sunday = plan.habits[13]!;
    const logs: TodayLog[] = [];
    let checks: Check[] = [];
    const shown = new Map<string, string[]>();
    for (let day = 0; day < 14; day += 1) {
      const today = addDays(MONDAY, day);
      // What the home reads: this week's checks, today's logs and per goal the latest before.
      const latest = new Map(logs.map((log) => [log.goal_node_id, log]));
      const week = checks.filter((item) => item.check_date >= weekStart(today));
      const result = list(plan, today, [...latest.values()], week);
      expect(result.picks).toHaveLength(4);
      expect(result.picks.some((pick) => !pick.habit)).toBe(true);
      const habits = result.picks.filter((pick) => pick.habit).map((pick) => pick.goal);
      const doneLogs = habits.map((item) => checkLog(item, today));
      const doneChecks = habits.map((item) => check(item, today));
      const evening = list(
        plan,
        today,
        [...latest.values(), ...doneLogs],
        [...week, ...doneChecks],
      );
      expect(ids(evening)).toEqual(ids(result));
      logs.push(...doneLogs);
      checks = [...checks, ...doneChecks];
      for (const item of habits) shown.set(item.id, [...(shown.get(item.id) ?? []), today]);
    }
    expect(plan.habits.filter((item) => !shown.has(item.id))).toEqual([]);
    expect(shown.get(sunday.id)).toEqual(['2027-03-07', '2027-03-14']);
    expect(shown.get(sunday.id)!.map(isoWeekday)).toEqual([7, 7]);
  });
});

describe('a first week that began late', () => {
  const rule = (effective_from: string, times_per_week: number): HabitRule => ({
    effective_from,
    kind: 'weekly_count',
    weekdays: null,
    times_per_week,
  });
  const day = (rules: HabitRule[], date: string, end = '2027-12-31') =>
    habitDay(rules, { start: rules[0]!.effective_from, end }, [], date);

  it('says so only when the start is what lowers the target', () => {
    // Saturday 6 March.
    expect(day([rule('2027-03-06', 3)], '2027-03-06')).toMatchObject({
      week_target: 2,
      week_shortened: true,
      week_days_left: 2,
    });
    expect(day([rule('2027-03-06', 3)], '2027-03-08').week_shortened).toBe(false);
    expect(day([rule('2027-03-06', 2)], '2027-03-06').week_shortened).toBe(false);
    expect(day([rule(MONDAY, 7)], MONDAY).week_shortened).toBe(false);
    // The last week of the plan is short for another reason.
    expect(day([rule(MONDAY, 3)], '2027-03-08', '2027-03-09')).toMatchObject({
      week_target: 2,
      week_shortened: false,
    });
    // So is a week in which the rule was changed.
    const changed = [rule(MONDAY, 2), rule('2027-03-13', 3)];
    expect(day(changed, '2027-03-13')).toMatchObject({ week_target: 2, week_shortened: false });
  });
});
