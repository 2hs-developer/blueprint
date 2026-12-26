import type { RepeatKind } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayNumber,
  habitDay,
  habitDays,
  habitPeriod,
  habitProgress,
  habitProgressPct,
  habitSlots,
  habitStreak,
  isoWeekday,
  isScheduledOn,
  localDateInZone,
  ruleOn,
  weekDates,
  weekStart,
  type HabitRule,
} from '../src/index.js';

// 2027-01-04 is a Monday. Days of January 2027 are written as numbers.
const jan = (day: number) => `2027-01-${String(day).padStart(2, '0')}`;
const days = (...list: number[]) => list.map(jan);
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => jan(from + index));

function rule(kind: RepeatKind, from: string, value?: number | number[]): HabitRule {
  return {
    effective_from: from,
    kind,
    weekdays: kind === 'weekdays' ? (value as number[]) : null,
    times_per_week: kind === 'weekly_count' ? (value as number) : null,
  };
}
const daily = (from = jan(4)) => rule('daily', from);
const onDays = (weekdays: number[], from = jan(4)) => rule('weekdays', from, weekdays);
const perWeek = (times: number, from = jan(4)) => rule('weekly_count', from, times);
const period = (start: number, end: number) => ({ start: jan(start), end: jan(end) });

describe('calendar dates', () => {
  it('knows weekdays, with Monday as 1 and Sunday as 7', () => {
    expect(isoWeekday('2027-01-04')).toBe(1);
    expect(isoWeekday('2027-01-03')).toBe(7);
    expect(isoWeekday('2027-01-01')).toBe(5);
    expect(isoWeekday('1970-01-01')).toBe(4);
    expect(isoWeekday('1969-12-31')).toBe(3);
  });

  it('starts weeks on Monday, across months and years', () => {
    expect(weekStart('2027-01-04')).toBe('2027-01-04');
    expect(weekStart('2027-01-10')).toBe('2027-01-04');
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(weekDates('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('adds days across month ends and leap days', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(dayNumber('2027-01-11') - dayNumber('2027-01-04')).toBe(7);
  });

  it('rejects anything that is not a real YYYY-MM-DD date', () => {
    for (const bad of ['2027-02-30', '2027-1-4', '2027-01-04T00:00:00Z', '', 'today']) {
      expect(() => dayNumber(bad), bad).toThrow(RangeError);
    }
  });

  it('turns one instant into different local dates, and so different weeks', () => {
    // Sunday 15:30 UTC is already Monday 00:30 in Seoul.
    const instant = '2027-01-03T15:30:00Z';
    expect(localDateInZone(instant, 'Asia/Seoul')).toBe('2027-01-04');
    expect(localDateInZone(instant, 'UTC')).toBe('2027-01-03');
    expect(localDateInZone(instant, 'America/Los_Angeles')).toBe('2027-01-03');
    expect(localDateInZone(new Date('2027-01-03T14:59:59Z'), 'Asia/Seoul')).toBe('2027-01-03');
    expect(weekStart(localDateInZone(instant, 'Asia/Seoul'))).toBe('2027-01-04');
    expect(weekStart(localDateInZone(instant, 'UTC'))).toBe('2026-12-28');
    expect(() => localDateInZone('not a time', 'UTC')).toThrow(RangeError);
  });
});

describe('habit period', () => {
  it('runs from the first rule to the end of the plan', () => {
    const rules = [perWeek(3, '2027-03-08'), daily('2027-03-01')];
    expect(habitPeriod(rules, { year: 2027, period_end: null })).toEqual({
      start: '2027-03-01',
      end: '2027-12-31',
    });
    expect(habitPeriod(rules, { year: 2027, period_end: '2027-06-30' })).toEqual({
      start: '2027-03-01',
      end: '2027-06-30',
    });
  });

  it('runs to the end of the starting year when the plan is already over', () => {
    expect(habitPeriod([daily('2028-02-01')], { year: 2027, period_end: null })).toEqual({
      start: '2028-02-01',
      end: '2028-12-31',
    });
  });

  it('is null without a rule', () => {
    expect(habitPeriod([], { year: 2027, period_end: null })).toBeNull();
  });
});

describe('habit progress', () => {
  it('rounds half up, shows a first check as 1% and keeps 100% for all done', () => {
    expect(habitProgressPct(0, 7)).toBe(0);
    expect(habitProgressPct(1, 3)).toBe(33);
    expect(habitProgressPct(2, 3)).toBe(67);
    expect(habitProgressPct(1, 8)).toBe(13);
    expect(habitProgressPct(1, 365)).toBe(1);
    expect(habitProgressPct(364, 365)).toBe(99);
    expect(habitProgressPct(365, 365)).toBe(100);
    expect(habitProgressPct(400, 365)).toBe(100);
    expect(habitProgressPct(0, 0)).toBe(0);
    expect(habitProgressPct(3, 0)).toBe(0);
  });

  it('daily: every day of the period is one occurrence', () => {
    const rules = [daily()];
    const week = period(4, 10);
    expect(habitProgress(rules, week, [])).toEqual({
      planned: 7,
      done: 0,
      progress_pct: 0,
      status: 'todo',
    });
    expect(habitProgress(rules, week, days(4))).toMatchObject({
      done: 1,
      progress_pct: 14,
      status: 'in_progress',
    });
    expect(habitProgress(rules, week, range(4, 10))).toMatchObject({
      done: 7,
      progress_pct: 100,
      status: 'done',
    });
  });

  it('goes back down when a date is unchecked', () => {
    const rules = [daily()];
    const all = range(4, 10);
    const without = all.filter((date) => date !== jan(6));
    expect(habitProgress(rules, period(4, 10), without)).toMatchObject({
      done: 6,
      progress_pct: 86,
      status: 'in_progress',
    });
    expect(habitProgress(rules, period(4, 10), [])).toMatchObject({ progress_pct: 0 });
  });

  it('ignores checks outside the period and repeated dates', () => {
    const checks = [jan(3), jan(4), jan(4), jan(11), '2026-12-31'];
    expect(habitProgress([daily()], period(4, 10), checks)).toMatchObject({ planned: 7, done: 1 });
  });

  it('weekdays: only the chosen weekdays are occurrences', () => {
    const rules = [onDays([1, 3, 5])];
    // Two weeks: Mon 4, Wed 6, Fri 8, Mon 11, Wed 13, Fri 15.
    expect(habitProgress(rules, period(4, 17), [])).toMatchObject({ planned: 6 });
    // Tue 5 is not scheduled, so it adds nothing.
    expect(habitProgress(rules, period(4, 17), days(4, 5, 8))).toMatchObject({
      done: 2,
      progress_pct: 33,
    });
  });

  it('N per week: each Monday-Sunday week has N occurrences, extra checks add nothing', () => {
    const rules = [perWeek(3)];
    // Four checks in week 1 count as 3; one in week 2.
    expect(habitProgress(rules, period(4, 17), days(4, 5, 6, 7, 17))).toEqual({
      planned: 6,
      done: 4,
      progress_pct: 67,
      status: 'in_progress',
    });
  });

  it('N per week: Sunday and the next Monday belong to different weeks', () => {
    const rules = [perWeek(2)];
    expect(habitProgress(rules, period(4, 17), days(10, 11))).toMatchObject({
      planned: 4,
      done: 2,
      progress_pct: 50,
    });
    // The same two checks inside one week fill that week.
    const slots = habitSlots(rules, period(4, 17), days(9, 10));
    expect(slots.map((slot) => [slot.start, slot.end, slot.planned, slot.done])).toEqual([
      [jan(4), jan(10), 2, 2],
      [jan(11), jan(17), 2, 0],
    ]);
  });

  it('N per week: a week cut short plans at most the days it has', () => {
    // Starts on Saturday 9: the first week has two days.
    expect(habitProgress([perWeek(3, jan(9))], period(9, 17), [])).toMatchObject({ planned: 5 });
    // Starts on Wednesday 6: five days are enough for five.
    expect(habitProgress([perWeek(5, jan(6))], period(6, 10), [])).toMatchObject({ planned: 5 });
    // Ends on Tuesday 12: the last week has two days.
    expect(habitProgress([perWeek(3)], period(4, 12), days(11, 12))).toMatchObject({
      planned: 5,
      done: 2,
    });
  });

  it('a rule changed at a week start keeps the earlier weeks under the old rule', () => {
    const rules = [daily(), perWeek(2, jan(11))];
    // Week 1 daily (7), weeks 2 and 3 twice each.
    const checks = [...range(4, 10), ...days(11, 12, 13)];
    expect(habitProgress(rules, period(4, 24), checks)).toEqual({
      planned: 11,
      done: 9,
      progress_pct: 82,
      status: 'in_progress',
    });
    // Seen as daily all along it would be 10 of 21; seen as twice a week, 4 of 6.
    expect(habitProgress([daily()], period(4, 24), checks).progress_pct).toBe(48);
    expect(habitProgress([perWeek(2)], period(4, 24), checks).progress_pct).toBe(67);
  });

  it('a rule changed in the middle of a week splits that week', () => {
    const rules = [daily(), perWeek(3, jan(7))];
    // Mon-Wed daily (3) + Thu-Sun three times (3).
    const slots = habitSlots(rules, period(4, 10), days(4, 6, 7, 8, 9, 10));
    expect(slots.map((slot) => [slot.unit, slot.start, slot.end, slot.planned, slot.done])).toEqual(
      [
        ['day', jan(4), jan(4), 1, 1],
        ['day', jan(5), jan(5), 1, 0],
        ['day', jan(6), jan(6), 1, 1],
        ['week', jan(7), jan(10), 3, 3],
      ],
    );
    expect(habitProgress(rules, period(4, 10), days(4, 6, 7, 8, 9, 10))).toMatchObject({
      planned: 6,
      done: 5,
      progress_pct: 83,
    });
  });

  it('a check on a day the new rule no longer schedules stops counting', () => {
    const checks = days(5, 12);
    expect(habitProgress([daily()], period(4, 17), checks).done).toBe(2);
    // From week 2 on only Mondays: Tue 12 no longer counts, Tue 5 still does.
    expect(habitProgress([daily(), onDays([1], jan(11))], period(4, 17), checks)).toMatchObject({
      planned: 8,
      done: 1,
    });
  });

  it('does not depend on the order of rules or checks', () => {
    const a = habitProgress([perWeek(2, jan(11)), daily()], period(4, 24), days(12, 4, 11, 5));
    const b = habitProgress([daily(), perWeek(2, jan(11))], period(4, 24), days(4, 5, 11, 12));
    expect(a).toEqual(b);
  });

  it('finds the rule in force on a date', () => {
    const rules = [perWeek(2, jan(11)), daily()];
    expect(ruleOn(rules, jan(3))).toBeNull();
    expect(ruleOn(rules, jan(4))?.kind).toBe('daily');
    expect(ruleOn(rules, jan(10))?.kind).toBe('daily');
    expect(ruleOn(rules, jan(11))?.kind).toBe('weekly_count');
  });
});

describe('streaks', () => {
  it('is zero without checks', () => {
    expect(habitStreak([daily()], period(4, 31), [], jan(10))).toEqual({
      current: 0,
      best: 0,
      unit: 'day',
    });
  });

  it('daily: today does not break the streak until it is over', () => {
    const rules = [daily()];
    const checks = days(4, 5, 6, 8, 9);
    // Thu 7 was missed. Today (Sun 10) is still open.
    expect(habitStreak(rules, period(4, 31), checks, jan(10))).toEqual({
      current: 2,
      best: 3,
      unit: 'day',
    });
    expect(habitStreak(rules, period(4, 31), [...checks, jan(10)], jan(10))).toMatchObject({
      current: 3,
      best: 3,
    });
    // The next day, with Sunday missed, the run is gone.
    expect(habitStreak(rules, period(4, 31), checks, jan(11))).toMatchObject({
      current: 0,
      best: 3,
    });
  });

  it('daily: unchecking a day in the middle splits the run', () => {
    const rules = [daily()];
    expect(habitStreak(rules, period(4, 31), range(4, 10), jan(10))).toMatchObject({
      current: 7,
      best: 7,
    });
    const without = range(4, 10).filter((date) => date !== jan(7));
    expect(habitStreak(rules, period(4, 31), without, jan(10))).toMatchObject({
      current: 3,
      best: 3,
    });
  });

  it('daily: runs across a week and a month boundary', () => {
    const p = { start: '2027-01-25', end: '2027-12-31' };
    const checks = [...range(25, 31), '2027-02-01', '2027-02-02'];
    expect(habitStreak([daily('2027-01-25')], p, checks, '2027-02-02')).toMatchObject({
      current: 9,
      best: 9,
    });
  });

  it('weekdays: days that are not scheduled neither count nor break', () => {
    const rules = [onDays([1, 3, 5])];
    const checks = days(4, 6, 8, 11);
    expect(habitStreak(rules, period(4, 31), checks, jan(12))).toEqual({
      current: 4,
      best: 4,
      unit: 'day',
    });
    // Wed 13 is open today, and missed once Thursday comes.
    expect(habitStreak(rules, period(4, 31), checks, jan(13)).current).toBe(4);
    expect(habitStreak(rules, period(4, 31), checks, jan(14))).toMatchObject({
      current: 0,
      best: 4,
    });
  });

  it('N per week: counts weeks that met the target; this week stays open', () => {
    const rules = [perWeek(2)];
    const checks = days(4, 9, 12, 17, 19);
    expect(habitStreak(rules, period(4, 31), checks, jan(20))).toEqual({
      current: 2,
      best: 2,
      unit: 'week',
    });
    expect(habitStreak(rules, period(4, 31), [...checks, jan(20)], jan(20)).current).toBe(3);
    // Week 3 ended with one check: the run is gone in week 4.
    expect(habitStreak(rules, period(4, 31), checks, jan(27))).toMatchObject({
      current: 0,
      best: 2,
    });
  });

  it('counts in the unit of the rule in force today and restarts at a unit change', () => {
    const rules = [daily(), perWeek(2, jan(11))];
    const checks = [...range(4, 10), ...days(11, 13)];
    expect(habitStreak(rules, period(4, 31), checks, jan(17))).toEqual({
      current: 1,
      best: 1,
      unit: 'week',
    });
    expect(habitStreak(rules, period(4, 31), checks, jan(10))).toEqual({
      current: 7,
      best: 7,
      unit: 'day',
    });
  });

  it('ignores future checks and stops at the end of the period', () => {
    const rules = [daily()];
    expect(habitStreak(rules, period(4, 31), days(4, 5, 20, 21, 22), jan(5))).toMatchObject({
      current: 2,
      best: 2,
    });
    expect(habitStreak(rules, period(4, 10), range(8, 10), '2027-03-01')).toMatchObject({
      current: 3,
      best: 3,
    });
  });
});

describe('one date of a habit', () => {
  it('daily: due until checked', () => {
    const rules = [daily()];
    expect(habitDay(rules, period(4, 31), [], jan(5))).toEqual({
      date: jan(5),
      scheduled: true,
      checked: false,
      week_done: null,
      week_target: null,
      week_days_left: null,
      week_shortened: false,
      due: true,
    });
    expect(habitDay(rules, period(4, 31), days(5), jan(5))).toMatchObject({
      checked: true,
      due: false,
    });
  });

  it('weekdays: other days and days outside the period are not scheduled', () => {
    const rules = [onDays([1, 3, 5])];
    expect(isScheduledOn(rules, period(4, 31), jan(6))).toBe(true);
    expect(isScheduledOn(rules, period(4, 31), jan(5))).toBe(false);
    expect(isScheduledOn(rules, period(4, 31), jan(1))).toBe(false);
    expect(isScheduledOn(rules, period(4, 31), '2027-02-01')).toBe(false);
    expect(habitDay(rules, period(4, 31), [], jan(5))).toMatchObject({
      scheduled: false,
      due: false,
    });
  });

  it('N per week: nothing is due once the week reached its target', () => {
    const rules = [perWeek(2)];
    expect(habitDay(rules, period(4, 31), days(4), jan(6))).toMatchObject({
      scheduled: true,
      checked: false,
      week_done: 1,
      week_target: 2,
      due: true,
    });
    expect(habitDay(rules, period(4, 31), days(4, 5), jan(6))).toMatchObject({
      checked: false,
      week_done: 2,
      week_target: 2,
      due: false,
    });
    // Last week's checks do not carry over.
    expect(habitDay(rules, period(4, 31), days(4, 5), jan(11))).toMatchObject({
      week_done: 0,
      due: true,
    });
  });

  it('N per week: a week split by a rule change counts only its own part', () => {
    const rules = [daily(), perWeek(3, jan(7))];
    // Mon-Wed belonged to the daily rule; Thu-Sun has room for three.
    expect(habitDay(rules, period(4, 31), days(4, 5, 6, 7), jan(8))).toMatchObject({
      week_done: 1,
      week_target: 3,
      due: true,
    });
    // A later version cuts the week short as well.
    const cut = [perWeek(3), daily(jan(6))];
    expect(habitDay(cut, period(4, 31), days(4), jan(5))).toMatchObject({
      week_done: 1,
      week_target: 2,
    });
  });

  it('gives a whole week at once', () => {
    const week = habitDays([onDays([1, 3, 5])], period(4, 31), days(4, 6), weekDates(jan(6)));
    expect(week.map((day) => (day.checked ? 'x' : day.due ? 'o' : '-')).join('')).toBe('x-x-o--');
  });
});
