import { describe, expect, it } from 'vitest';
import { START_COPY, type PlanRead } from '@blueprint/client';
import { ruleInput, talkOf, type TodayEntry } from '../lib/plan-items';

const CLOCK = { today: '2026-12-26', now: '2026-12-26T12:00:00Z', utcOffsetMinutes: 540 };

function plan(chosen: boolean, progress = 0): PlanRead {
  const goal = {
    id: 'g',
    level: 'action',
    title: '물 한 잔',
    stage: chosen ? 'doing' : null,
    progress_pct: progress,
    status: progress ? 'in_progress' : 'todo',
  };
  return {
    home: { chosen, day: '2026-12-26', starts_on: null, picks: [] },
    habits: { rules: [], checks: [] },
    logs: [],
    detail: { board: { period_start: null, title: '계획' }, goals: [goal] },
  } as unknown as PlanRead;
}
const entry = (of: PlanRead) =>
  ({ plan: of, pick: { goal_id: 'g', title: '물 한 잔' }, repeat: null }) as unknown as TodayEntry;

describe('the sentence over today', () => {
  const c = START_COPY.today;
  it('praises a first day only on a plan that has one', () => {
    const [old, fresh] = [plan(false, 40), plan(true)];
    const first = (entries: TodayEntry[]) => (item: TodayEntry) => item === entries[0];
    const of = (one: PlanRead) => {
      const entries = [entry(one), entry(one)];
      return talkOf([one], entries, first(entries), CLOCK);
    };
    expect(of(old)).toEqual([]);
    expect(of(fresh)).toEqual([c.firstDayBegun]);
  });
  it('says so when all of it is done', () => {
    const one = plan(false);
    expect(talkOf([one], [entry(one)], () => true, CLOCK)).toEqual([c.allDone]);
  });
});

it('reads a stored rule back as it was given', () => {
  expect(ruleInput(null)).toBeNull();
  expect(ruleInput({ kind: 'weekly_count', weekdays: null, times_per_week: 3 })).toEqual({
    kind: 'weekly_count',
    times_per_week: 3,
  });
});
