import { describe, expect, it } from 'vitest';
import { monthWeeks, shiftMonth, yearMonthOf } from '../src/lib/calendar';

describe('monthWeeks', () => {
  it('starts weeks on Sunday and pads both ends', () => {
    // 1 January 2027 is a Friday.
    const weeks = monthWeeks(2027, 1);
    expect(weeks[0]).toEqual([null, null, null, null, null, '2027-01-01', '2027-01-02']);
    expect(weeks.at(-1)).toEqual(['2027-01-31', null, null, null, null, null, null]);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('knows leap years', () => {
    expect(monthWeeks(2028, 2).flat().filter(Boolean)).toHaveLength(29);
    expect(monthWeeks(2027, 2).flat().filter(Boolean)).toHaveLength(28);
  });
});

describe('shiftMonth', () => {
  it('crosses years in both directions', () => {
    expect(shiftMonth({ year: 2027, month: 12 }, 1)).toEqual({ year: 2028, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth({ year: 2027, month: 6 }, 12)).toEqual({ year: 2028, month: 6 });
  });

  it('stops at the years a deadline may have', () => {
    expect(shiftMonth({ year: 2000, month: 1 }, -1)).toBeNull();
    expect(shiftMonth({ year: 2100, month: 12 }, 1)).toBeNull();
  });

  it('reads the month of a date', () => {
    expect(yearMonthOf('2027-03-09')).toEqual({ year: 2027, month: 3 });
  });
});
