import { beforeEach, describe, expect, it } from 'vitest';
import { pickFocusGoals } from '../src/index.js';
import { board, resetIds } from './helpers.js';

beforeEach(resetIds);

const NOW = '2027-03-15T09:00:00+09:00';
const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString();

describe('focus goals', () => {
  it('suggests only goals without children that are not done', () => {
    const fixture = board(2, [2, 0], (s, a) => (a === 0 ? 100 : 0));
    const picked = pickFocusGoals(fixture.nodes, {}, NOW, 'week', 10);
    expect(picked.map((item) => item.goal.id)).toEqual([
      fixture.actions[0]![1]!.id,
      fixture.subs[1]!.id,
    ]);
    expect(picked.every((item) => item.reason === 'no_activity')).toBe(true);
  });

  it('orders overdue, due soon, stale, then active goals', () => {
    const fixture = board(1, [5]);
    const [overdue, dueSoon, stale, active, never] = fixture.actions[0]!.map((node) => ({
      ...node,
      target_date: null as string | null,
    })) as [GoalWithDate, GoalWithDate, GoalWithDate, GoalWithDate, GoalWithDate];
    overdue.target_date = '2027-03-10';
    dueSoon.target_date = '2027-03-18';
    const nodes = [fixture.core, fixture.subs[0]!, active, stale, never, dueSoon, overdue];
    const activity = {
      [overdue.id]: daysAgo(1),
      [dueSoon.id]: daysAgo(1),
      [stale.id]: daysAgo(12),
      [active.id]: daysAgo(2),
    };
    const picked = pickFocusGoals(nodes, activity, NOW, 'week', 10);
    expect(picked.map((item) => [item.goal.id, item.reason])).toEqual([
      [overdue.id, 'overdue'],
      [dueSoon.id, 'due_soon'],
      [never.id, 'no_activity'],
      [stale.id, 'stale'],
      [active.id, 'in_progress'],
    ]);
    expect(picked[0]!.days_until_target).toBeLessThan(0);
    expect(picked[3]!.days_since_activity).toBe(12);
  });

  it('uses a 30 day window for the month and respects the limit', () => {
    const fixture = board(1, [3]);
    const [a, b, c] = fixture.actions[0]! as [GoalWithDate, GoalWithDate, GoalWithDate];
    const activity = new Map([
      [a.id, daysAgo(12)],
      [b.id, daysAgo(40)],
      [c.id, daysAgo(3)],
    ]);
    const month = pickFocusGoals(fixture.nodes, activity, NOW, 'month');
    expect(month).toHaveLength(2);
    expect(month[0]).toMatchObject({ reason: 'stale', days_since_activity: 40 });
    expect(month[0]!.goal.id).toBe(b.id);
    expect(month[1]!.reason).toBe('in_progress');
    expect(pickFocusGoals(fixture.nodes, activity, NOW, 'month', 0)).toEqual([]);
  });
});

type GoalWithDate = ReturnType<typeof board>['core'];
