import type { GoalNode } from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import { countDoneThisWeek, type TodayLog } from '../src/index.js';
import { goal, resetIds } from './helpers.js';

beforeEach(resetIds);

// 2027-03-15 is a Monday; today is Wednesday.
const TODAY = '2027-03-17';
const at = (date: string, time = '12:00:00') => `${date}T${time}+09:00`;
const log = (
  target: GoalNode,
  previous_pct: number,
  new_pct: number,
  logged_at: string,
  is_undo = false,
): TodayLog => ({ goal_node_id: target.id, previous_pct, new_pct, logged_at, is_undo });

describe('things done this week', () => {
  const count = (
    goals: GoalNode[],
    logs: TodayLog[],
    checkDates: string[] = [],
    habits: GoalNode[] = [],
  ) =>
    countDoneThisWeek({
      goals,
      logs,
      rules: habits.map((item) => ({ goal_node_id: item.id })),
      checks: checkDates.map((check_date) => ({ check_date })),
      today: TODAY,
      utcOffsetMinutes: 540,
    });

  it('adds the checks since Monday and the goals finished since Monday', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const done = (pct = 100) => goal('action', sub, { progress_pct: pct });
    const [monday, sunday, half] = [done(), done(), done(50)];
    const logs = [
      log(monday, 40, 100, at('2027-03-15', '00:00:00')),
      log(sunday, 40, 100, at('2027-03-14', '23:59:59')),
      log(half, 0, 50, at('2027-03-16')),
    ];
    const checks = ['2027-03-14', '2027-03-15', '2027-03-15', '2027-03-17'];
    expect(count([core, sub, monday, sunday, half], logs, checks)).toBe(4);
    expect(count([core, sub], [])).toBe(0);
  });

  it('leaves out what was taken back, and counts it once when done again', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const undone = goal('action', sub, { progress_pct: 40 });
    const again = goal('action', sub, { progress_pct: 100 });
    const older = goal('action', sub, { progress_pct: 100 });
    const logs = [
      log(undone, 40, 100, at('2027-03-16')),
      log(undone, 100, 40, at('2027-03-16', '13:00:00'), true),
      log(again, 0, 100, at('2027-03-15')),
      log(again, 100, 0, at('2027-03-16'), true),
      log(again, 0, 100, at(TODAY)),
      // Finished long ago; lowered this week and put back.
      log(older, 100, 50, at('2027-03-16')),
      log(older, 50, 100, at('2027-03-16', '13:00:00'), true),
    ];
    expect(count([core, sub, undone, again, older], logs)).toBe(1);
  });

  it('counts a habit by its checks only, and no goal that is made of others', () => {
    const core = goal('core', null, { progress_pct: 100 });
    const sub = goal('sub', core, { progress_pct: 100 });
    const habit = goal('action', sub, { progress_pct: 100 });
    const logs = [core, sub, habit].map((item) => log(item, 99, 100, at(TODAY)));
    expect(count([core, sub, habit], logs, [TODAY], [habit])).toBe(1);
  });
});
