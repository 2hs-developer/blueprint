import { describe, expect, it } from 'vitest';
import {
  buildGoalTree,
  canCheckEarly,
  computeProgress,
  habitDay,
  habitPeriod,
  habitProgress,
  progressOptionsFor,
  projectMandalart,
  type HabitRule,
} from '../src/index.js';
import { board } from './helpers.js';

const rule = (effective_from: string, rest: Partial<HabitRule> = {}): HabitRule => ({
  effective_from,
  kind: 'daily',
  weekdays: null,
  times_per_week: null,
  ...rest,
});
// 2027-01-01 is a Friday; ten days, so that shares are easy to read.
const PLAN = { year: 2027, period_start: '2027-01-01', period_end: '2027-01-10' };
const progress = (rules: HabitRule[], checks: string[], plan = PLAN) =>
  habitProgress(rules, habitPeriod(rules, plan)!, checks);

describe('checks before the start day', () => {
  it('add one planned and one done day, without days in between', () => {
    expect(progress([rule('2027-01-01')], ['2026-12-28'])).toMatchObject({ planned: 11, done: 1 });
    const mondays = [rule('2027-01-01', { kind: 'weekdays', weekdays: [1] })];
    expect(progress(mondays, ['2026-12-31'])).toMatchObject({ planned: 2, done: 1 });
  });

  it('do not count on plans without a start day, or for a habit that began later', () => {
    const old = { ...PLAN, period_start: null as unknown as string };
    expect(progress([rule('2027-01-01')], ['2026-12-31'], old)).toMatchObject({ done: 0 });
    expect(progress([rule('2027-01-05')], ['2027-01-04'])).toMatchObject({ planned: 6, done: 0 });
  });

  it('count toward N per week in the same week', () => {
    const rules = [rule('2027-01-01', { kind: 'weekly_count', times_per_week: 3 })];
    const checks = ['2026-12-31'];
    expect(progress(rules, checks)).toMatchObject({ planned: 6, done: 1 });
    const day = habitDay(rules, habitPeriod(rules, PLAN)!, checks, '2027-01-01');
    expect(day).toMatchObject({ week_done: 1, week_target: 3 });
  });

  it('are possible from the day the plan was made', () => {
    const period = habitPeriod([rule('2027-01-01')], PLAN)!;
    expect(canCheckEarly(period, '2026-12-31', '2026-12-31')).toBe(true);
    expect(canCheckEarly(period, '2026-12-30', '2026-12-31')).toBe(false);
    expect(canCheckEarly(period, '2027-01-01', '2026-12-31')).toBe(false);
  });
});

describe('a stopped habit', () => {
  const checks = ['2027-01-01', '2027-01-02'];
  const stopped = [rule('2027-01-01', { last_date: '2027-01-02' })];

  it('is due no more, keeps its days and does not become done', () => {
    expect(progress(stopped, checks)).toMatchObject({ planned: 10, done: 2, progress_pct: 20 });
    const day = habitDay(stopped, habitPeriod(stopped, PLAN)!, checks, '2027-01-05');
    expect(day).toMatchObject({ scheduled: false, due: false });
  });

  it('started again, does not count the days in between', () => {
    const again = [...stopped, rule('2027-01-08')];
    expect(progress(again, checks)).toMatchObject({ planned: 5, done: 2 });
    const day = habitDay(again, habitPeriod(again, PLAN)!, checks, '2027-01-08');
    expect(day.due).toBe(true);
  });

  it('cuts the week of an N-per-week rule at the stop', () => {
    const weekly = { kind: 'weekly_count', times_per_week: 3 } as const;
    const rules = [
      rule('2027-01-01', { ...weekly, last_date: '2027-01-04' }),
      rule('2027-01-08', weekly),
    ];
    // Fri-Sun, Mon, then Fri-Sun again.
    expect(progress(rules, [])).toMatchObject({ planned: 7 });
  });
});

describe('progress by items', () => {
  const options = progressOptionsFor({ period_start: '2027-01-01' });

  it('averages the items a plan has', () => {
    const { nodes, core, subs } = board(2, [2, 1], (s) => (s === 0 ? 100 : 40));
    const result = computeProgress(buildGoalTree(nodes), options);
    expect(subs.map((sub) => result.get(sub.id)!.progress_pct)).toEqual([100, 40]);
    // (100 + 100 + 40) / 3, not the average of the two areas.
    expect(result.get(core.id)!.progress_pct).toBe(80);
    expect(projectMandalart(nodes, {}, options).achievement_pct).toBe(80);
  });

  it('counts all 64 the same as before, started or not', () => {
    const { nodes, core } = board(8, [], (s) => (s === 0 ? 100 : 0));
    const tree = buildGoalTree(nodes);
    expect(computeProgress(tree, options).get(core.id)!.exact).toBe(12.5);
    expect(computeProgress(tree).get(core.id)!.exact).toBe(12.5);
  });

  it('leaves older plans on eight slots', () => {
    expect(progressOptionsFor({ period_start: null })).toEqual({ countBy: 'slots' });
    const { nodes, core } = board(1, [1], () => 100);
    const tree = buildGoalTree(nodes);
    expect(computeProgress(tree).get(core.id)!.exact).toBe(100 / 64);
    expect(computeProgress(tree, options).get(core.id)!.progress_pct).toBe(100);
  });

  it('gives areas without items 0', () => {
    const { nodes, core } = board(2, [0, 0]);
    expect(computeProgress(buildGoalTree(nodes), options).get(core.id)!.progress_pct).toBe(0);
  });
});
