import { describe, expect, it } from 'vitest';
import {
  buildProgressLog,
  daysSince,
  isStale,
  lastActivityByGoal,
  progressDelta,
  staleThresholdDays,
} from '../src/index.js';
import { uuid } from './helpers.js';

const at = (day: number) => `2027-01-${String(day).padStart(2, '0')}T09:00:00+09:00`;

describe('progress logs', () => {
  it('computes the signed delta', () => {
    expect(progressDelta(20, 60)).toBe(40);
    expect(progressDelta(60, 20)).toBe(-40);
    expect(progressDelta(0, 0)).toBe(0);
  });

  it('builds a log row for a change', () => {
    expect(
      buildProgressLog({
        goal_node_id: uuid(1),
        cell_id: uuid(2),
        previous_pct: 20,
        new_pct: 60,
        source: 'mcp',
        note: '  러닝 30분  ',
        logged_at: at(3),
      }),
    ).toEqual({
      cell_id: uuid(2),
      goal_node_id: uuid(1),
      delta_note: '러닝 30분',
      previous_pct: 20,
      new_pct: 60,
      source: 'mcp',
      habit_date: null,
      habit_checked: null,
      is_undo: false,
      logged_at: at(3),
    });
  });

  it('skips a change with the same value and no note, keeps a note-only entry', () => {
    const base = { goal_node_id: uuid(1), previous_pct: 50, new_pct: 50, logged_at: at(3) };
    expect(buildProgressLog({ ...base, source: 'app' })).toBeNull();
    expect(buildProgressLog({ ...base, source: 'app', note: '   ' })).toBeNull();
    expect(buildProgressLog({ ...base, source: 'web', note: '메모만' })).toMatchObject({
      cell_id: null,
      delta_note: '메모만',
    });
  });
});

describe('staleness', () => {
  it('finds the latest activity per goal', () => {
    const latest = lastActivityByGoal([
      { goal_node_id: uuid(1), logged_at: at(2) },
      { goal_node_id: uuid(1), logged_at: at(9) },
      { goal_node_id: uuid(2), logged_at: at(5) },
      { goal_node_id: uuid(1), logged_at: at(4) },
    ]);
    expect(latest.get(uuid(1))).toBe(at(9));
    expect(latest.get(uuid(2))).toBe(at(5));
  });

  it('counts whole days and never goes negative', () => {
    expect(daysSince(at(1), at(8))).toBe(7);
    expect(daysSince(at(1), '2027-01-01T20:00:00+09:00')).toBe(0);
    expect(daysSince(at(8), at(1))).toBe(0);
    expect(() => daysSince('nope', at(1))).toThrow(RangeError);
  });

  it('marks goals without recent activity as stale', () => {
    expect(staleThresholdDays('week')).toBe(7);
    expect(staleThresholdDays('month')).toBe(30);
    expect(isStale(undefined, at(1), 'week')).toBe(true);
    expect(isStale(at(1), at(7), 'week')).toBe(false);
    expect(isStale(at(1), at(8), 'week')).toBe(true);
    expect(isStale(at(1), at(8), 'month')).toBe(false);
    expect(isStale(at(1), at(31), 'month')).toBe(true);
  });
});
