import type { HomeModel } from '@blueprint/client';
import { describe, expect, it } from 'vitest';
import { canRemindOnFirstDay, startWordOf, weekOf } from '../src/plan/days';

const from = (day: string, starts_on: string | null) => ({ day, starts_on });

describe('startWordOf', () => {
  it('says when a plan that waits begins, and nothing once it runs', () => {
    expect(startWordOf(from('2026-12-20', '2026-12-21'), '2026-12-20')).toBe('tomorrow');
    expect(startWordOf(from('2026-12-20', '2027-01-01'), '2026-12-20')).toBe('january');
    expect(startWordOf(from('2026-12-21', null), '2026-12-20')).toBe('after_sleep');
    expect(startWordOf(from('2026-12-21', null), '2026-12-21')).toBeNull();
  });
});

it('asks about a reminder only when the phone can plan it', () => {
  const model = (starts_on: string | null, kind: string) =>
    ({ day: '2026-12-20', starts_on, picks: [{ kind }] }) as unknown as HomeModel;
  expect(canRemindOnFirstDay(model('2026-12-21', 'habit'), 'tomorrow')).toBe(true);
  expect(canRemindOnFirstDay(model('2026-12-21', 'goal'), 'tomorrow')).toBe(false);
  expect(canRemindOnFirstDay(model('2027-01-01', 'habit'), 'january')).toBe(false);
  expect(canRemindOnFirstDay(model(null, 'habit'), null)).toBe(false);
});

it('marks the days of a week that are done, due and off', () => {
  const rule = {
    goal_node_id: 'g',
    kind: 'weekdays',
    weekdays: [1, 3, 5],
    times_per_week: null,
    effective_from: '2027-01-04',
    ends_on: null,
  };
  const week = weekOf(
    'g',
    [rule] as unknown as Parameters<typeof weekOf>[1],
    [{ goal_node_id: 'g', check_date: '2027-01-04' }] as unknown as Parameters<typeof weekOf>[2],
    { year: 2027, period_start: '2027-01-01', period_end: '2027-12-31' } as unknown as Parameters<
      typeof weekOf
    >[3],
    '2027-01-06',
  );
  expect(week?.marks.map(({ state }) => state)).toEqual([
    'done',
    'off',
    'today',
    'off',
    'open',
    'off',
    'off',
  ]);
});
