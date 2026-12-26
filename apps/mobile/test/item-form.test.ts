import { describe, expect, it } from 'vitest';
import {
  EMPTY_FORM,
  changesOf,
  dateOf,
  formFromTitle,
  formOf,
  itemOf,
  pickedDue,
  repeatOf,
  titleErrorOf,
  withWeekday,
} from '../src/plan/item-form';

const stored = {
  id: 'i1',
  title: '산책',
  repeat: { kind: 'weekly_count' as const, times_per_week: 3 },
  time_of_day: 'evening' as const,
  due_date: null,
  ask: false,
};

describe('the form of one item', () => {
  it('reads and writes the same rule', () => {
    expect(itemOf(stored, formOf(stored))).toEqual(stored);
    expect(changesOf(formOf(stored), formOf(stored))).toEqual([]);
  });

  it('leaves how often open when the words do not say it', () => {
    const form = formOf({ ...stored, repeat: null, ask: true });
    expect(form.often).toBeNull();
    expect(itemOf(stored, form)).toMatchObject({ ask: true, repeat: null });
  });

  it('takes seven weekdays as every day', () => {
    const form = { ...EMPTY_FORM, often: 'weekdays' as const, weekdays: [1, 2, 3, 4, 5, 6, 7] };
    expect(repeatOf(form)).toEqual({ kind: 'daily' });
  });

  it('keeps the last weekday', () => {
    expect(withWeekday([1], 1)).toBeNull();
    expect(withWeekday([1, 3], 1)).toEqual([3]);
  });

  it('reads how often from a new name', () => {
    expect(formFromTitle(EMPTY_FORM, '물 한 잔 매일').often).toBe('daily');
  });

  it('says only what changed, and drops a date from something repeated', () => {
    const once = formOf({ ...stored, repeat: null, due_date: '2027-02-01' });
    expect(changesOf(once, { ...once, often: 'daily' }).map(({ kind }) => kind)).toEqual([
      'repeat',
      'due',
    ]);
  });
});

it('allows a long name of the AI, but none longer', () => {
  const long = 'ㄱ'.repeat(50);
  expect(titleErrorOf(long, long)).toBeNull();
  expect(titleErrorOf(`${long}ㄱ`, long)).not.toBeNull();
  expect(titleErrorOf(' ', long)).not.toBeNull();
});

it('keeps a picked date between the start and the end', () => {
  expect(dateOf(2027, 2, 31)).toBe('2027-02-28');
  expect(pickedDue(1, 8, '2026-12-27', '2027-12-31')).toBe('2027-01-08');
  expect(pickedDue(12, 30, '2027-01-01', '2027-05-22')).toBe('2027-05-22');
});
