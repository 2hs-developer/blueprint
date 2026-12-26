import type { GoalNode } from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  habitDay,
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
  const ranksOf = ({ rules, habits }: Setup, today: string, logs: TodayLog[], checks: Check[]) => {
    const ranks = rankHabits(rules, checks, BOARD, logs, today, KST);
    return habits.map((item) => ranks.get(item.id)!);
  };

  it('puts rare weekdays first, then own days, tight weeks and the longest unchecked', () => {
    // Saturday 6 March: two days left in the week.
    const today = '2027-03-06';
    const plan = setup([daily, daily, weekly(1), weekly(2), weekly(3), on(1, 2, 3, 4, 6), on(6)]);
    const [recent, old, one, two, met, workdays, saturday] = plan.habits as [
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
      check(workdays, '2027-03-04'),
      ...['2027-03-01', '2027-03-02', '2027-03-03'].map((date) => check(met, date)),
    ];
    const ranks = ranksOf(plan, today, [], checks);
    expect(ranks.map((rank) => rank.rare_weekday).indexOf(true)).toBe(6);
    expect(ranks.map((rank) => rank.spare_days)).toEqual([null, null, 1, 0, 2, null, null]);
    expect(ranks.map((rank) => rank.days_unchecked)).toEqual([1, 4, 5, 5, 3, 2, 5]);
    // Nobody's own day is a Saturday: the other days had fewer turns.
    expect(ranks.some((rank) => rank.own_day)).toBe(false);
    expect(ids(list(plan, today, [], checks, 10))).toEqual([
      saturday.id,
      two.id,
      one.id,
      old.id,
      workdays.id,
      recent.id,
    ]);
    // Tuesday is the own day of the first daily habit, though the others wait longer.
    const tuesday = ranksOf(plan, '2027-03-02', [], [check(recent, MONDAY)]);
    expect(tuesday.map((rank) => rank.own_day)).toEqual([
      true,
      ...Array.from({ length: 6 }, () => false),
    ]);
    expect(ids(list(plan, '2027-03-02', [], [check(recent, MONDAY)], 10))[0]).toBe(recent.id);
  });

  it('counts a habit on three or more weekdays like a daily one', () => {
    const plan = setup([on(1, 2), on(1, 2, 3), on(1, 2, 3, 4, 5, 6, 7), daily]);
    const ranks = ranksOf(plan, MONDAY, [], []);
    expect(ranks.map((rank) => rank.rare_weekday)).toEqual([true, false, false, false]);
  });

  it('gives each habit one own day a week, spread evenly over the days it is due', () => {
    const workday = on(1, 2, 3, 4, 5);
    const plan = setup([...Array.from({ length: 9 }, () => daily), workday, workday, weekly(2)]);
    const days = Array.from({ length: 7 }, (_, day) =>
      ranksOf(plan, addDays(MONDAY, day), [], []).map((rank) => rank.own_day),
    );
    for (const habit of plan.habits.keys()) {
      expect(days.filter((day) => day[habit])).toHaveLength(1);
    }
    expect(days.slice(5).some((day) => day[9] || day[10])).toBe(false);
    for (const day of days) {
      expect([1, 2]).toContain(day.filter(Boolean).length);
    }
  });

  it('stops counting at seven days, from the start when never checked, and rotates ties', () => {
    const plan = setup([daily, daily, daily]);
    const [first] = plan.habits as [GoalNode];
    const old = [checkLog(first, '2027-03-02')];
    const waits = (today: string) =>
      ranksOf(plan, today, old, []).map((rank) => rank.days_unchecked);
    expect(waits('2027-03-03')).toEqual([2, 2, 2]);
    expect(waits('2027-03-09')).toEqual([7, 7, 7]);
    expect(waits('2027-04-20')).toEqual([7, 7, 7]);
    const turns = [0, 1, 2].map((day) =>
      ranksOf(plan, addDays('2027-04-20', day), old, []).map((rank) => rank.turn),
    );
    for (const turn of turns) expect([...turn].sort()).toEqual([0, 1, 2]);
    expect(new Set(turns.map((turn) => turn.indexOf(0))).size).toBe(3);
  });

  it('reads the last check of an earlier week from the logs, not one taken back this week', () => {
    const plan = setup([daily, daily, daily]);
    const [first, second, third] = plan.habits as [GoalNode, GoalNode, GoalNode];
    const logs = [
      checkLog(first, '2027-03-07'),
      checkLog(second, '2027-03-04'),
      checkLog(third, '2027-03-08'),
    ];
    const waits = ranksOf(plan, '2027-03-09', logs, []).map((rank) => rank.days_unchecked);
    expect(waits).toEqual([2, 5, 7]);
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
    expect(rankHabits(plan.rules, after, BOARD, logs, today, KST)).toEqual(
      rankHabits(plan.rules, before, BOARD, [], today, KST),
    );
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

describe('two weeks on the home (4 rows)', () => {
  const DAYS = 14;
  const workdays = on(1, 2, 3, 4, 5);
  const MIX = [
    ...Array.from({ length: 6 }, () => daily),
    ...[3, 3, 2, 2, 1, 1].map(weekly),
    on(2, 4),
    on(7),
  ];

  /** Someone who checks every habit shown, except the ones they ignore. */
  function simulate(repeats: Repeat[], ignored: number[] = []) {
    resetIds();
    const plan = setup(repeats, [{}, {}, { progress_pct: 30 }], 8);
    const logs: TodayLog[] = [];
    const checks: Check[] = [];
    const days = Array.from({ length: DAYS }, (_, day) => {
      const today = addDays(MONDAY, day);
      // What the home reads: this week's checks and per goal the latest log before today.
      const latest = [...new Map(logs.map((log) => [log.goal_node_id, log])).values()];
      const week = checks.filter((item) => item.check_date >= weekStart(today));
      const states = summarizeHabits(plan.rules, week, BOARD, today);
      const morning = list(plan, today, latest, week);
      expect(morning.picks).toHaveLength(4);
      expect(morning.picks.some((pick) => !pick.habit)).toBe(true);
      const shown = morning.picks.filter((pick) => pick.habit).map((pick) => pick.goal);
      const done = shown.filter((item) => !ignored.includes(plan.habits.indexOf(item)));
      const doneLogs = done.map((item) => checkLog(item, today));
      const doneChecks = done.map((item) => check(item, today));
      const evening = list(plan, today, [...latest, ...doneLogs], [...week, ...doneChecks]);
      expect(ids(evening)).toEqual(ids(morning));
      logs.push(...doneLogs);
      checks.push(...doneChecks);
      return {
        shown: plan.habits.map((item) => shown.includes(item)),
        // This week's target is reached: nothing left to show.
        rests: plan.habits.map(({ id }) => states.get(id)!.scheduled && !states.get(id)!.due),
      };
    });
    /** Per habit: the fewest showings in any 7 days in a row without a rest. */
    const fewest = plan.habits.map((_, habit) => {
      const counts = Array.from({ length: DAYS - 6 }, (_, from) => days.slice(from, from + 7))
        .filter((span) => !span.some((day) => day.rests[habit]))
        .map((span) => span.filter((day) => day.shown[habit]).length);
      return Math.min(...counts, DAYS);
    });
    return {
      fewest,
      shownOn: (habit: number) => days.flatMap((day, n) => (day.shown[habit] ? [n] : [])),
    };
  }

  it('shows every habit of a mixed board every week, and the Sunday one on Sunday', () => {
    const { fewest, shownOn } = simulate(MIX);
    expect(Math.min(...fewest), fewest.join(',')).toBeGreaterThanOrEqual(1);
    for (const habit of MIX.keys()) expect(shownOn(habit).length).toBeGreaterThanOrEqual(2);
    expect(shownOn(13)).toEqual([6, 13]);
  });

  it('shows four Monday to Friday habits and six daily ones every week', () => {
    const { fewest } = simulate([
      ...Array.from({ length: 4 }, () => workdays),
      ...Array.from({ length: 6 }, () => daily),
    ]);
    expect(Math.min(...fewest), fewest.join(',')).toBeGreaterThanOrEqual(1);
  });

  it.each([[[0, 1, 2]], [[3, 6, 10]], [[6, 7, 8]], [[9, 12, 13]]])(
    'still shows every habit every week when %j are never checked',
    (ignored) => {
      const { fewest } = simulate(MIX, ignored);
      expect(Math.min(...fewest), fewest.join(',')).toBeGreaterThanOrEqual(1);
    },
  );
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
