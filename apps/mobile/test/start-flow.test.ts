import { readPlanLines } from '@blueprint/core';
import type { PlanDraft, PlanItem, PlanStart } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  areaTitle,
  cutByEnd,
  draftBack,
  draftFrom,
  localClock,
  periodOf,
  planOfHand,
  planOfRow,
  startWords,
  swapOf,
  withChips,
  withHand,
  type OpenPlan,
} from '../src/flow/model';

const item = (id: string, change: Partial<PlanItem> = {}): PlanItem => ({
  id,
  title: id,
  repeat: { kind: 'daily' },
  time_of_day: 'any',
  due_date: null,
  ask: false,
  ...change,
});
const draft: PlanDraft = {
  wish: '몸 챙기기',
  end_day: null,
  areas: [
    { title: '몸', items: [item('a1'), item('a2'), item('a3')] },
    { title: '여행', items: [item('b1', { repeat: null, due_date: '2027-01-08' })] },
  ],
  starters: ['a1', 'b1'],
};
const plan: OpenPlan = {
  source: 'ai',
  draft,
  counted_from: '2026-12-21',
  picks: ['a1', 'b1'],
  starters: ['a1', 'b1'],
  line: '몸',
  change_id: 'c',
};
const evening = { date: '2026-12-20', hour: 21 };

describe('periodOf', () => {
  it('starts tomorrow in the evening and offers 1 January in December', () => {
    expect(periodOf(plan, evening, false)).toMatchObject({
      word: 'tomorrow',
      start_day: '2026-12-21',
      end_day: '2027-12-31',
      january: true,
    });
    expect(periodOf(plan, evening, true).start_day).toBe('2027-01-01');
  });

  it('offers no choice when tomorrow is 1 January, or in spring', () => {
    expect(periodOf(plan, { date: '2026-12-31', hour: 21 }, true).january).toBe(false);
    expect(periodOf(plan, { date: '2027-04-02', hour: 9 }, true)).toMatchObject({
      word: 'today',
      january: false,
    });
  });
});

it('moves due dates with the start and back again', () => {
  const later = draftFrom(plan, '2027-01-01');
  expect(later.areas[1]!.items[0]!.due_date).toBe('2027-01-19');
  expect(draftBack(plan, later, '2027-01-01')).toEqual(draft);
});

describe('startWords', () => {
  const period = periodOf(plan, evening, false);
  it('says who picked, how many are left, and that the first ones are back', () => {
    expect(startWords(plan, draft, period, false).help).toContain('AI가');
    expect(startWords({ ...plan, picks: ['a1'] }, draft, period, false).help).toContain('3개');
    expect(startWords(plan, draft, period, true).help).toContain('되돌렸어요');
  });

  it('names the first day when the start is a day off', () => {
    const friday = item('f', { repeat: { kind: 'weekdays', weekdays: [5] } });
    const own = { ...draft, areas: [{ title: '몸', items: [friday] }] };
    const words = startWords({ ...plan, draft: own, picks: ['f'] }, own, period, false);
    expect(words.lead).toContain('금요일부터');
    expect(words.note).toContain('쉬는 날');
  });
});

it('swaps for the next one of the area that is not picked, or none', () => {
  expect(swapOf(draft, ['a2', 'a1'], 'a2')?.id).toBe('a3');
  expect(swapOf(draft, ['a3'], 'a3')?.id).toBe('a1');
  expect(swapOf(draft, ['b1'], 'b1')).toBeNull();
});

it('counts the dates after the end, not those of repeating items', () => {
  expect(cutByEnd(draft, '2027-01-07')).toBe(1);
  expect(cutByEnd(draft, '2027-01-08')).toBe(0);
});

it('puts the chips behind the words', () => {
  expect(withChips(' 잘 살기. ', ['돈', '몸'])).toBe('잘 살기. 돈, 몸');
  expect(withChips('잘 살기', [])).toBe('잘 살기');
});

describe('a plan written by hand', () => {
  const lines = (n: number) =>
    readPlanLines(Array.from({ length: n }, (_, index) => `일 ${index} 매일`).join('\n'));
  const hand = (n: number) =>
    planOfHand({ items: lines(n), picks: [], change_id: 'h' }, ' ', '2026-12-21');

  it('picks up to five, else the first three, and makes areas of eight', () => {
    expect(hand(5).picks).toHaveLength(5);
    expect(hand(9).picks).toHaveLength(3);
    expect(hand(9).draft.areas.map(({ title }) => title)).toEqual([areaTitle(1), areaTitle(2)]);
    expect(hand(1).line).toBeNull();
  });

  it('is added to the plan of the AI, and taken out again', () => {
    const both = withHand(plan, lines(2))!;
    expect(both.draft.areas).toHaveLength(3);
    expect(both.picks).toHaveLength(4);
    expect(withHand(both, [])).toMatchObject({ draft, picks: plan.picks });
  });
});

it('keeps only picks that are still in the plan', () => {
  const made = new Date(2026, 11, 20, 21);
  const row = {
    line: '몸',
    draft,
    picks: ['gone'],
    change_id: 'c',
    making_since: made.toISOString(),
  } as unknown as PlanStart;
  expect(planOfRow(row)).toMatchObject({ picks: draft.starters, counted_from: '2026-12-21' });
  expect(planOfRow({ ...row, draft: null })).toBeNull();
  expect(localClock(made)).toEqual(evening);
});
