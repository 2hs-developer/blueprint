import { readPlanLines } from '@blueprint/core';
import type { PlanDraft, PlanItem, PlanStart } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  NO_HAND,
  areaTitle,
  cutByEnd,
  draftBack,
  draftFrom,
  dueFrom,
  firstStep,
  lineOver,
  localClock,
  mailboxOf,
  moveToHand,
  periodOf,
  picksOf,
  planOfHand,
  planOfRow,
  startWords,
  swapOf,
  wayOf,
  withChips,
  withHand,
  withItem,
  writeHand,
  type OpenPlan,
  type StartDraftRead,
} from '../src/index.js';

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

it('changes one item and keeps its id', () => {
  const next = withItem(draft, 'a1', { title: '걷기', id: 'other' });
  expect(next.areas[0]!.items[0]).toEqual({ ...draft.areas[0]!.items[0], title: '걷기' });
  expect(next.areas[1]).toEqual(draft.areas[1]);
});

it('says nothing about the others when there are none', () => {
  const own = { ...draft, areas: [draft.areas[0]!] };
  const all = { ...plan, source: 'hand' as const, draft: own, picks: ['a1', 'a2', 'a3'] };
  expect(startWords(all, own, periodOf(all, evening, false), false).help).toBeNull();
});

it('moves dates along when a plan waited, and leaves none before the start', () => {
  expect(draftFrom(plan, '2026-12-25').areas[1]!.items[0]!.due_date).toBe('2027-01-12');
  const late = dueFrom(draft, '2027-02-01');
  expect(late.areas[1]!.items[0]!.due_date).toBe('2027-02-01');
  expect(dueFrom(draft, '2026-12-01')).toBe(draft);
});

const LINE = '내년엔 몸 좀 챙기고 싶어';
const CLOCK = { date: '2026-12-26', hour: 21 };
const NONE: StartDraftRead = { state: 'none' };
const device = (change: object, state: 'own' | 'unclaimed' = 'own') =>
  ({
    state,
    draft: {
      line: LINE,
      line_at: '2026-12-26T12:00:00.000Z',
      hand: null,
      pressed: true,
      way: 'line',
      january: null,
      email: null,
      saved_at: '2026-12-26T12:00:00.000Z',
      ...change,
    },
  }) as StartDraftRead;
const server = (change: Partial<PlanStart>) =>
  ({
    line: '예전에 적은 글이에요',
    making: 'ready',
    making_since: '2026-12-26T09:00:00.000Z',
    draft: null,
    ...change,
  }) as PlanStart;

describe('where a member goes on', () => {
  it('asks for a line when there is nothing', () => {
    expect(firstStep(NONE, null, CLOCK)).toMatchObject({ step: 'line', line: '' });
  });

  it('goes on by itself only with own words that were sent', () => {
    expect(firstStep(device({}), null, CLOCK)).toEqual({ step: 'making', line: LINE, ask: true });
    expect(firstStep(device({ pressed: false }), null, CLOCK).step).toBe('line');
    expect(firstStep(device({}, 'unclaimed'), null, CLOCK)).toMatchObject({
      step: 'line',
      line: LINE,
    });
  });

  it('starts a plan written by hand without asking the AI, also from an older draft', () => {
    const hand = { text: '물 한 잔 매일', items: [{ id: 'a' }], picks: [], change_id: 'h' };
    expect(firstStep(device({ hand, way: 'hand' }), null, CLOCK)).toEqual({ step: 'hand' });
    expect(firstStep(device({ line: '', hand, way: null }), null, CLOCK)).toEqual({ step: 'hand' });
    expect(firstStep(device({ hand, way: null }), null, CLOCK).step).toBe('making');
    expect(wayOf({ line: '', hand: null, way: null })).toBe('line');
  });

  it('keeps a finished plan in front, and waits for one being made', () => {
    expect(firstStep(NONE, server({ draft }), CLOCK)).toEqual({ step: 'three' });
    expect(firstStep(NONE, server({ making: 'making' }), CLOCK)).toMatchObject({
      step: 'making',
      ask: false,
    });
  });

  it('says that tomorrow has come after the limit', () => {
    const limited = server({ making: 'limited' });
    expect(firstStep(NONE, limited, CLOCK)).toMatchObject({ note: 'limit' });
    expect(firstStep(NONE, limited, { date: '2026-12-28', hour: 9 })).toMatchObject({
      note: 'next_day',
    });
  });

  it('knows where some addresses are read', () => {
    expect(mailboxOf('someone@Naver.com ')).toBe('https://mail.naver.com');
    expect(mailboxOf('someone@example.test')).toBeNull();
    expect(mailboxOf('someone@notnaver.com')).toBeNull();
  });
});

describe('lines written by hand', () => {
  it('keeps what was chosen when a line is changed or added', () => {
    const first = writeHand(NO_HAND, '물 한 잔 매일\n산책 20분 주 3번');
    expect(picksOf(first)).toHaveLength(2);
    const chosen = { ...first, picks: [first.items[1]!.id] };
    expect(writeHand(chosen, `${first.text}\n책 읽기`).picks).toEqual([first.items[1]!.id]);
    expect(writeHand(chosen, '물 한 잔 매일').picks).toBeNull();
  });

  it('moves a long text once, after what is there', () => {
    const moved = moveToHand(writeHand(NO_HAND, '책 읽기'), '물 한 잔\n산책');
    expect(moved.items).toHaveLength(3);
    expect(moveToHand(moved, '물 한 잔\n산책').text).toBe(moved.text);
    expect(lineOver(` ${LINE} `)).toBe(LINE);
    expect(lineOver('가'.repeat(201))).toBe('');
  });
});
