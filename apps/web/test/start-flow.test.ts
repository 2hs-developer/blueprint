import { describe, expect, it } from 'vitest';
import type { StartDraftRead } from '@blueprint/client';
import type { PlanDraft, PlanStart } from '@blueprint/shared-types';
import { moveToHand, NO_HAND, picksOf, writeHand } from '../components/start-flow/hand';
import { dueFrom, firstStep, mailboxOf, START_FLOW } from '../lib/start-flow';

const CLOCK = { date: '2026-12-26', hour: 21 };
const LINE = '내년엔 몸 좀 챙기고 싶어';
const NONE = { state: 'none' } as unknown as StartDraftRead;

function device(change: Record<string, unknown>, state: 'own' | 'unclaimed' = 'own') {
  return {
    state,
    draft: {
      line: LINE,
      hand: null,
      pressed: true,
      email: null,
      saved_at: '2026-12-26T12:00:00.000Z',
      ...change,
    },
  } as unknown as StartDraftRead;
}
function server(change: Partial<PlanStart>) {
  return {
    line: '예전에 적은 글이에요',
    making: 'ready',
    making_since: '2026-12-26T09:00:00.000Z',
    updated_at: '2026-12-26T09:00:00.000Z',
    draft: null,
    ...change,
  } as unknown as PlanStart;
}
const DRAFT = { areas: [] } as unknown as PlanDraft;

describe('where a member goes on', () => {
  it('is off unless it was turned on at build time', () => {
    expect(START_FLOW).toBe(false);
  });

  it('asks for a line when there is nothing', () => {
    expect(firstStep(NONE, undefined, null, CLOCK)).toMatchObject({ step: 'line', line: '' });
  });

  it('goes on by itself only with own words that were sent', () => {
    expect(firstStep(device({}), 'line', null, CLOCK)).toEqual({
      step: 'making',
      line: LINE,
      ask: true,
    });
    expect(firstStep(device({ pressed: false }), 'line', null, CLOCK).step).toBe('line');
  });

  it('shows words nobody claimed, and leaves the button to the person', () => {
    expect(firstStep(device({}, 'unclaimed'), 'line', null, CLOCK)).toMatchObject({
      step: 'line',
      line: LINE,
    });
  });

  it('starts a plan written by hand without asking the AI', () => {
    const hand = { text: '물 한 잔 매일', items: [{ id: 'a' }], picks: null };
    expect(firstStep(device({ line: '', hand }), 'hand', null, CLOCK)).toEqual({ step: 'hand' });
  });

  it('keeps a finished plan in front, and waits for one being made', () => {
    expect(firstStep(NONE, undefined, server({ draft: DRAFT }), CLOCK)).toEqual({ step: 'three' });
    expect(firstStep(NONE, undefined, server({ making: 'making' }), CLOCK)).toMatchObject({
      step: 'making',
      ask: false,
    });
  });

  it('says that tomorrow has come after the limit', () => {
    const limited = server({ making: 'limited' });
    expect(firstStep(NONE, undefined, limited, CLOCK)).toMatchObject({ note: 'limit' });
    expect(firstStep(NONE, undefined, limited, { date: '2026-12-28', hour: 9 })).toMatchObject({
      note: 'next_day',
    });
  });
});

describe('small things on the way', () => {
  it('moves a day that passed while the plan waited to its start', () => {
    const draft = {
      areas: [
        { items: [{ due_date: '2026-12-20' }, { due_date: null }, { due_date: '2027-03-01' }] },
      ],
    } as unknown as PlanDraft;
    expect(dueFrom(draft, '2027-01-01').areas[0]?.items.map((item) => item.due_date)).toEqual([
      '2027-01-01',
      null,
      '2027-03-01',
    ]);
    expect(dueFrom(draft, '2026-12-01')).toBe(draft);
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

  it('moves a long text once', () => {
    const moved = moveToHand(writeHand(NO_HAND, '책 읽기'), '물 한 잔\n산책');
    expect(moved.items).toHaveLength(3);
    expect(moveToHand(moved, '물 한 잔\n산책').text).toBe(moved.text);
  });
});
