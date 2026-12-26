import type { GoalNode } from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  calendarDaysBetween,
  localDateOf,
  pickTodayGoals,
  placesForGoals,
  staleAfterDays,
  summarizeActivity,
  summarizeHabits,
  type TodayHabit,
  type TodayLog,
  type TodayPicks,
} from '../src/index.js';
import { board, deepFreeze, goal, resetIds } from './helpers.js';

beforeEach(resetIds);

// Goals from the helpers are created on 2027-01-01 (Korea time).
const TODAY = '2027-03-15';
const KST = 540;
const at = (date: string, time = '12:00:00') => `${date}T${time}+09:00`;

function log(target: GoalNode, previous_pct: number, new_pct: number, logged_at: string): TodayLog {
  return { goal_node_id: target.id, previous_pct, new_pct, logged_at };
}

function run(
  goals: readonly GoalNode[],
  logs: readonly TodayLog[] = [],
  options: { today?: string; offset?: number; limit?: number; archived?: boolean } = {},
): TodayPicks<GoalNode> {
  const today = options.today ?? TODAY;
  const utcOffsetMinutes = options.offset ?? KST;
  return pickTodayGoals({
    goals,
    activity: summarizeActivity(logs, today, utcOffsetMinutes),
    today,
    utcOffsetMinutes,
    ...(options.limit === undefined ? {} : { limit: options.limit }),
    ...(options.archived === undefined ? {} : { archived: options.archived }),
  });
}

const ids = (result: TodayPicks<GoalNode>) => result.picks.map((pick) => pick.goal.id);
const reasons = (result: TodayPicks<GoalNode>) => result.picks.map((pick) => pick.reason);

/** A started goal that was last changed yesterday: neither stale nor new. */
const fresh = (target: GoalNode) => log(target, 0, target.progress_pct, at('2027-03-14'));

describe('today picks: candidates', () => {
  it('considers only action goals without children', () => {
    const core = goal('core', null);
    const filled = goal('sub', core);
    const emptySub = goal('sub', core);
    const leaf = goal('action', filled, { progress_pct: 30 });
    const parentAction = goal('action', filled, { progress_pct: 30 });
    const nested = goal('action', parentAction, { progress_pct: 30 });
    const result = run([core, filled, emptySub, leaf, parentAction, nested], [], { limit: 10 });
    expect(ids(result)).toEqual([leaf.id, nested.id]);
    expect(result.picks[0]!.area?.id).toBe(filled.id);
  });

  it('leaves out goals completed before today and keeps the ones completed today', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const old = goal('action', sub, { progress_pct: 100 });
    const doneToday = goal('action', sub, { progress_pct: 100 });
    const open = goal('action', sub, { progress_pct: 20 });
    const result = run(
      [core, sub, old, doneToday, open],
      [
        log(old, 50, 100, at('2027-03-14', '23:59:00')),
        log(doneToday, 40, 100, at(TODAY, '08:00:00')),
        fresh(open),
      ],
    );
    expect(ids(result)).toEqual([doneToday.id, open.id]);
    expect(result.picks[0]).toMatchObject({ done_today: true, start_pct: 40 });
    expect(result.picks[1]).toMatchObject({ done_today: false, progressed_today: false });
    expect(result.done_count).toBe(1);
    expect(result.state).toBe('active');
  });

  it('brings back a goal that was complete and is reopened today', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const reopened = goal('action', sub, { progress_pct: 50 });
    const result = run(
      [core, sub, reopened],
      [log(reopened, 0, 100, at('2027-03-01')), log(reopened, 100, 50, at(TODAY))],
    );
    expect(result.picks).toHaveLength(1);
    expect(result.picks[0]).toMatchObject({ start_pct: 50, done_today: false, reason: 'stale' });
  });
});

describe('today picks: order', () => {
  it('orders overdue, due soon, long untouched, in progress by progress, then not started', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const notStarted = goal('action', sub);
    const active30 = goal('action', sub, { progress_pct: 30 });
    const active60 = goal('action', sub, { progress_pct: 60 });
    const stale = goal('action', sub, { progress_pct: 50 });
    const dueSoon = goal('action', sub, { target_date: '2027-03-18' });
    const overdue = goal('action', sub, { target_date: '2027-03-12', progress_pct: 90 });
    const result = run(
      [notStarted, active30, core, overdue, stale, sub, dueSoon, active60],
      [fresh(active30), fresh(active60), fresh(overdue), log(stale, 0, 50, at('2027-03-01'))],
      { limit: 10 },
    );
    expect(ids(result)).toEqual([
      overdue.id,
      dueSoon.id,
      stale.id,
      active60.id,
      active30.id,
      notStarted.id,
    ]);
    expect(reasons(result)).toEqual([
      'overdue',
      'due_soon',
      'stale',
      'in_progress',
      'in_progress',
      'not_started',
    ]);
    expect(result.picks[0]).toMatchObject({ days_left: -3, days_untouched: 1 });
    expect(result.picks[1]).toMatchObject({ days_left: 3 });
    expect(result.picks[2]).toMatchObject({ days_left: null, days_untouched: 14 });
  });

  it('puts the most recently missed deadline first, then the nearest one', () => {
    const fixture = board(1, [4]);
    const [a, b, c, d] = fixture.actions[0]!.map((node, index) => ({
      ...node,
      target_date: ['2027-03-10', '2027-03-14', '2027-03-20', '2027-03-15'][index]!,
    }));
    const result = run([fixture.core, fixture.subs[0]!, a!, b!, c!, d!]);
    expect(ids(result)).toEqual([b!.id, a!.id, d!.id, c!.id]);
    expect(result.picks.map((pick) => pick.days_left)).toEqual([-1, -5, 0, 5]);
  });

  it('uses a 7 day window for due soon and a 14 day window for overdue', () => {
    const fixture = board(1, [4]);
    const dates = ['2027-03-22', '2027-03-23', '2027-03-01', '2027-02-28'];
    const nodes = fixture.actions[0]!.map((node, index) => ({
      ...node,
      target_date: dates[index]!,
    }));
    const result = run([fixture.core, fixture.subs[0]!, ...nodes]);
    const byId = new Map(result.picks.map((pick) => [pick.goal.id, pick]));
    expect(byId.get(nodes[0]!.id)).toMatchObject({ reason: 'due_soon', days_left: 7 });
    expect(byId.get(nodes[1]!.id)).toMatchObject({ reason: 'not_started', days_left: 8 });
    expect(byId.get(nodes[2]!.id)).toMatchObject({ reason: 'overdue', days_left: -14 });
    // Past the window the deadline no longer decides; the date is still reported.
    expect(byId.get(nodes[3]!.id)).toMatchObject({ reason: 'not_started', days_left: -15 });
  });

  it('orders not started goals by the first action of every area', () => {
    const fixture = board(3, [2, 2, 2]);
    const started = {
      ...fixture.actions[0]![0]!,
      progress_pct: 10,
      status: 'in_progress' as const,
    };
    const nodes = fixture.nodes.map((node) => (node.id === started.id ? started : node));
    const result = run(nodes, [fresh(started)]);
    expect(ids(result)).toEqual([
      started.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[2]![0]!.id,
      fixture.actions[0]![1]!.id,
      fixture.actions[1]![1]!.id,
    ]);
  });

  it('breaks ties by board position, whatever the input order', () => {
    const fixture = board(4, [3, 3, 3, 3], () => 40);
    const shuffled = [...fixture.nodes].reverse();
    const first = run(fixture.nodes);
    expect(ids(run(shuffled))).toEqual(ids(first));
    expect(run(fixture.nodes)).toEqual(first);
    // Same staleness everywhere: first two of area 1, first two of area 2, first of area 3.
    expect(ids(first)).toEqual([
      fixture.actions[0]![0]!.id,
      fixture.actions[0]![1]!.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[1]![1]!.id,
      fixture.actions[2]![0]!.id,
    ]);
  });

  it('does not mutate its input', () => {
    const fixture = board(2, [2, 2], () => 40);
    const frozen = deepFreeze(fixture.nodes);
    expect(() => run(frozen)).not.toThrow();
  });
});

describe('today picks: last touched', () => {
  it('ignores note-only logs', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const noted = goal('action', sub, { progress_pct: 50 });
    const result = run(
      [core, sub, noted],
      [log(noted, 0, 50, at('2027-03-01')), log(noted, 50, 50, at('2027-03-14'))],
    );
    expect(result.picks[0]).toMatchObject({ reason: 'stale', days_untouched: 14 });
  });

  it('falls back to the creation date, and to unknown without one', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const created = goal('action', sub, { progress_pct: 50 });
    const unknown = { ...goal('action', sub, { progress_pct: 80 }) };
    delete (unknown as Partial<GoalNode>).created_at;
    const result = run([core, sub, created, unknown]);
    // Unknown counts as the longest untouched.
    expect(ids(result)).toEqual([unknown.id, created.id]);
    expect(result.picks[0]).toMatchObject({ reason: 'stale', days_untouched: null });
    expect(result.picks[1]).toMatchObject({ reason: 'stale', days_untouched: 73 });
  });

  it('counts a goal as stale sooner or later depending on its period', () => {
    expect(staleAfterDays(null)).toBe(7);
    expect(staleAfterDays('day')).toBe(2);
    expect(staleAfterDays('week')).toBe(7);
    expect(staleAfterDays('month')).toBe(14);
    expect(staleAfterDays('year')).toBe(30);

    const core = goal('core', null);
    const sub = goal('sub', core);
    const daily = goal('action', sub, { progress_pct: 20, period: 'day' });
    const weekly = goal('action', sub, { progress_pct: 30, period: 'week' });
    const yearly = goal('action', sub, { progress_pct: 40, period: 'year' });
    const touched = (target: GoalNode, date: string) => log(target, 0, target.progress_pct, date);
    const result = run(
      [core, sub, daily, weekly, yearly],
      [
        touched(daily, at('2027-03-13')),
        touched(weekly, at('2027-03-09')),
        touched(yearly, at('2027-03-01')),
      ],
    );
    const byId = new Map(result.picks.map((pick) => [pick.goal.id, pick.reason]));
    expect(byId.get(daily.id)).toBe('stale');
    expect(byId.get(weekly.id)).toBe('in_progress');
    expect(byId.get(yearly.id)).toBe('in_progress');
  });

  it('splits logs around the start of the local day', () => {
    const core = goal('core', null);
    const target = goal('action', core);
    const logs = [
      log(target, 0, 10, at('2027-03-10')),
      log(target, 10, 20, at('2027-03-12')),
      log(target, 20, 20, at('2027-03-14')),
      log(target, 20, 30, at(TODAY, '00:00:00')),
      log(target, 30, 40, at('2027-03-16')),
    ];
    const activity = summarizeActivity(logs, TODAY, KST);
    expect(activity.lastProgressAt.get(target.id)).toBe(at('2027-03-12'));
    expect(activity.todayLogs).toHaveLength(2);
  });
});

describe('today picks: stable through the day', () => {
  it('keeps the same list in the same order while the user works on it', () => {
    const fixture = board(3, [2, 2, 2], (s, a) => (a === 0 ? [70, 50, 0][s]! : 0));
    const [first, second] = [fixture.actions[0]![0]!, fixture.actions[1]![0]!];
    const before = [log(first, 0, 70, at('2027-03-14')), log(second, 0, 50, at('2027-03-01'))];
    const morning = run(fixture.nodes, before);
    expect(reasons(morning).slice(0, 2)).toEqual(['stale', 'in_progress']);

    // +10% on the stale goal, the other one completed, a 0% goal started.
    const third = morning.picks[2]!.goal;
    const worked = fixture.nodes.map((node) => {
      if (node.id === second.id) return { ...node, progress_pct: 60 };
      if (node.id === first.id) return { ...node, progress_pct: 100, status: 'done' as const };
      if (node.id === third.id)
        return { ...node, progress_pct: 10, status: 'in_progress' as const };
      return node;
    });
    const evening = run(worked, [
      ...before,
      log(second, 50, 60, at(TODAY, '09:00:00')),
      log(first, 70, 100, at(TODAY, '10:00:00')),
      log(third, 0, 10, at(TODAY, '11:00:00')),
    ]);
    expect(ids(evening)).toEqual(ids(morning));
    expect(reasons(evening)).toEqual(reasons(morning));
    expect(evening.picks.map((pick) => pick.done_today)).toEqual([
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(evening.picks.map((pick) => pick.progressed_today)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(evening.done_count).toBe(1);
  });

  it('shows a completion that was undone as not done', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const undone = goal('action', sub, { progress_pct: 30 });
    const result = run(
      [core, sub, undone],
      [
        fresh(undone),
        log(undone, 30, 100, at(TODAY, '10:00:00')),
        log(undone, 100, 30, at(TODAY, '10:00:05')),
      ],
    );
    expect(result.picks[0]).toMatchObject({
      reason: 'in_progress',
      start_pct: 30,
      done_today: false,
      progressed_today: true,
    });
  });
});

describe('today picks: spread and caps', () => {
  it('takes at most two picks from one area while other areas have candidates', () => {
    const fixture = board(2, [5, 2], (s, a) => (s === 0 ? 90 - a * 10 : 0));
    const result = run(fixture.nodes, fixture.actions[0]!.map(fresh));
    // 90 and 80 from area 1, both of area 2, then area 1 again to fill the list.
    expect(ids(result)).toEqual([
      fixture.actions[0]![0]!.id,
      fixture.actions[0]![1]!.id,
      fixture.actions[0]![2]!.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[1]![1]!.id,
    ]);
  });

  it('fills the list from one area when it is the only one', () => {
    const fixture = board(1, [8], () => 40);
    expect(run(fixture.nodes).picks).toHaveLength(5);
  });

  it('shows at most two overdue goals while other candidates exist', () => {
    const fixture = board(8, [1, 1, 1, 1, 1, 1, 1, 1]);
    const dates = ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14'];
    const nodes = fixture.nodes.map((node) => {
      const index = fixture.actions.findIndex((area) => area[0]!.id === node.id);
      return index >= 0 && index < 4 ? { ...node, target_date: dates[index]! } : node;
    });
    const result = run(nodes);
    expect(reasons(result)).toEqual([
      'overdue',
      'overdue',
      'not_started',
      'not_started',
      'not_started',
    ]);
    expect(ids(result)).toEqual([
      fixture.actions[3]![0]!.id,
      fixture.actions[2]![0]!.id,
      fixture.actions[4]![0]!.id,
      fixture.actions[5]![0]!.id,
      fixture.actions[6]![0]!.id,
    ]);
  });

  it('shows every overdue goal when nothing else is left', () => {
    const fixture = board(4, [1, 1, 1, 1]);
    const nodes = fixture.nodes.map((node) =>
      node.level === 'action' ? { ...node, target_date: '2027-03-10' } : node,
    );
    expect(reasons(run(nodes))).toEqual(['overdue', 'overdue', 'overdue', 'overdue']);
  });

  it('keeps one place for a goal that has not been started', () => {
    const fixture = board(4, [2, 2, 2, 1], (s, a) => (s === 3 ? 0 : 90 - (s * 2 + a) * 10));
    const started = fixture.actions.slice(0, 3).flat();
    const result = run(fixture.nodes, started.map(fresh));
    expect(ids(result)).toEqual([
      ...started.slice(0, 4).map((node) => node.id),
      fixture.actions[3]![0]!.id,
    ]);
    expect(reasons(result)).toEqual([
      'in_progress',
      'in_progress',
      'in_progress',
      'in_progress',
      'not_started',
    ]);
  });

  it('does not push out a deadline pick for a goal that has not been started', () => {
    const fixture = board(6, [1, 1, 1, 1, 1, 1], (s) => (s < 5 ? 50 : 0));
    const nodes = fixture.nodes.map((node) =>
      node.level === 'action' && node.progress_pct > 0
        ? { ...node, target_date: '2027-03-16' }
        : node,
    );
    expect(reasons(run(nodes))).toEqual([
      'due_soon',
      'due_soon',
      'due_soon',
      'due_soon',
      'due_soon',
    ]);
  });

  it('respects a custom limit', () => {
    const fixture = board(8, [], () => 40);
    expect(run(fixture.nodes, [], { limit: 3 }).picks).toHaveLength(3);
    expect(run(fixture.nodes, [], { limit: 12 }).picks).toHaveLength(12);
    expect(run(fixture.nodes, [], { limit: 0 }).picks).toEqual([]);
  });
});

describe('today picks: brand-new board', () => {
  it('returns three first steps from three different areas', () => {
    const fixture = board();
    const result = run(fixture.nodes);
    expect(result.state).toBe('first_steps');
    expect(ids(result)).toEqual([
      fixture.actions[0]![0]!.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[2]![0]!.id,
    ]);
    expect(reasons(result)).toEqual(['first_step', 'first_step', 'first_step']);
  });

  it('stays on the same first steps during the first day of work', () => {
    const fixture = board(4, [2, 2, 2, 2]);
    const first = fixture.actions[0]![0]!;
    const nodes = fixture.nodes.map((node) =>
      node.id === first.id ? { ...node, progress_pct: 10, status: 'in_progress' as const } : node,
    );
    const logs = [log(first, 0, 10, at(TODAY, '09:00:00'))];
    const sameDay = run(nodes, logs);
    expect(sameDay.state).toBe('first_steps');
    expect(ids(sameDay)).toEqual(ids(run(fixture.nodes)));
    expect(sameDay.picks[0]!.progressed_today).toBe(true);

    const nextDay = run(nodes, logs, { today: '2027-03-16' });
    expect(nextDay.state).toBe('active');
    expect(ids(nextDay)).toEqual([
      first.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[2]![0]!.id,
      fixture.actions[3]![0]!.id,
      fixture.actions[0]![1]!.id,
    ]);
    expect(reasons(nextDay)).toEqual([
      'in_progress',
      'not_started',
      'not_started',
      'not_started',
      'not_started',
    ]);
  });

  it('fills from fewer areas when the board has fewer than three', () => {
    const fixture = board(2, [3, 1]);
    expect(ids(run(fixture.nodes))).toEqual([
      fixture.actions[0]![0]!.id,
      fixture.actions[1]![0]!.id,
      fixture.actions[0]![1]!.id,
    ]);
    expect(run(fixture.nodes, [], { limit: 2 }).picks).toHaveLength(2);
  });

  it('is not brand-new once there is a deadline, earlier progress or a started goal', () => {
    const fixture = board(4, [2, 2, 2, 2]);
    const target = fixture.actions[0]![0]!;
    const withDate = fixture.nodes.map((node) =>
      node.id === target.id ? { ...node, target_date: '2027-12-31' } : node,
    );
    expect(run(withDate).state).toBe('active');
    expect(run(withDate).picks).toHaveLength(5);

    // Progress that was later put back to 0% still means the board is in use.
    const logs = [log(target, 0, 10, at('2027-03-10')), log(target, 10, 0, at('2027-03-11'))];
    expect(run(fixture.nodes, logs).state).toBe('active');

    const started = fixture.nodes.map((node) =>
      node.id === target.id ? { ...node, status: 'in_progress' as const } : node,
    );
    expect(run(started).state).toBe('active');
  });
});

describe('today picks: edge cases', () => {
  it('returns nothing for a finished board, except what was finished today', () => {
    const fixture = board(2, [2, 2], () => 100);
    const earlier = fixture.actions.flat().map((node) => log(node, 0, 100, at('2027-03-10')));
    const finished = run(fixture.nodes, earlier);
    expect(finished).toEqual({
      state: 'all_done',
      picks: [],
      done_count: 0,
      due_habits_not_shown: 0,
    });

    const last = fixture.actions[1]![1]!;
    const today = run(fixture.nodes, [
      ...earlier.filter((entry) => entry.goal_node_id !== last.id),
      log(last, 80, 100, at(TODAY, '07:00:00')),
    ]);
    expect(today.state).toBe('all_done');
    expect(ids(today)).toEqual([last.id]);
    expect(today.done_count).toBe(1);
  });

  it('returns nothing for a board without action goals', () => {
    const fixture = board(3, [0, 0, 0]);
    expect(run(fixture.nodes)).toEqual({
      state: 'no_actions',
      picks: [],
      done_count: 0,
      due_habits_not_shown: 0,
    });
    expect(run([])).toEqual({
      state: 'no_actions',
      picks: [],
      done_count: 0,
      due_habits_not_shown: 0,
    });
  });

  it('returns nothing for an archived board', () => {
    const fixture = board(2, [2, 2], () => 40);
    expect(run(fixture.nodes, [], { archived: true })).toEqual({
      state: 'archived',
      picks: [],
      done_count: 0,
      due_habits_not_shown: 0,
    });
  });

  it('decides what "today" is by the local date, not by UTC', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const target = goal('action', sub, { progress_pct: 50 });
    // 00:30 on March 15 in Korea is still March 14 in UTC.
    const logs = [
      { ...log(target, 0, 40, '2027-03-10T03:00:00Z') },
      { ...log(target, 40, 50, '2027-03-14T15:30:00Z') },
    ];
    const korea = run([core, sub, target], logs, { offset: KST });
    expect(korea.picks[0]).toMatchObject({
      start_pct: 40,
      progressed_today: true,
      days_untouched: 5,
    });
    const utc = run([core, sub, target], logs, { offset: 0 });
    expect(utc.picks[0]).toMatchObject({
      start_pct: 50,
      progressed_today: false,
      days_untouched: 1,
    });
  });

  it('counts calendar days, so one minute before midnight is still yesterday', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const target = goal('action', sub, { progress_pct: 50, target_date: '2027-03-16' });
    const logs = [log(target, 0, 50, at('2027-03-14', '23:59:00'))];
    expect(run([core, sub, target], logs).picks[0]).toMatchObject({
      days_untouched: 1,
      days_left: 1,
    });
    // One minute later the user's day changes; the deadline is now today.
    expect(run([core, sub, target], logs, { today: '2027-03-16' }).picks[0]).toMatchObject({
      days_untouched: 2,
      days_left: 0,
    });
  });

  it('converts instants to local dates for any offset', () => {
    expect(localDateOf('2027-03-14T15:30:00Z', 540)).toBe('2027-03-15');
    expect(localDateOf('2027-03-15T03:00:00Z', -300)).toBe('2027-03-14');
    expect(localDateOf('2027-12-31T23:59:59+09:00', 540)).toBe('2027-12-31');
    expect(calendarDaysBetween('2027-02-27', '2027-03-01')).toBe(2);
    expect(calendarDaysBetween('2028-02-27', '2028-03-01')).toBe(3);
    expect(calendarDaysBetween('2027-03-15', '2027-03-12')).toBe(-3);
  });

  it('rejects an invalid date instead of guessing', () => {
    const fixture = board(1, [1]);
    expect(() => run(fixture.nodes, [], { today: '2027-3-15' })).toThrow(RangeError);
    expect(() => run(fixture.nodes, [], { today: 'today' })).toThrow(RangeError);
    expect(() => localDateOf('not a time', 0)).toThrow(RangeError);
  });
});

describe('today picks: habits and undo', () => {
  const DUE: TodayHabit = { scheduled: true, checked: false, due: true };
  const CHECKED: TodayHabit = { scheduled: true, checked: true, due: false };
  const OFF: TodayHabit = { scheduled: false, checked: false, due: false };
  const WEEK_MET: TodayHabit = { scheduled: true, checked: false, due: false };

  function withHabits(
    goals: readonly GoalNode[],
    habits: [GoalNode, TodayHabit][],
    logs: TodayLog[] = [],
    limit?: number,
  ) {
    return pickTodayGoals({
      goals,
      activity: summarizeActivity(logs, TODAY, KST),
      today: TODAY,
      utcOffsetMinutes: KST,
      habits: new Map(habits.map(([target, state]) => [target.id, state])),
      ...(limit === undefined ? {} : { limit }),
    });
  }

  it('ranks a habit that is due today with the due-today group', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const other = goal('sub', core);
    const overdue = goal('action', sub, { target_date: '2027-03-13' });
    const tomorrow = goal('action', sub, { target_date: '2027-03-16' });
    const dueToday = goal('action', other, { target_date: TODAY });
    const habit = goal('action', other, { progress_pct: 40 });
    const stale = goal('action', other, { progress_pct: 30 });
    const result = withHabits(
      deepFreeze([core, sub, other, overdue, tomorrow, dueToday, habit, stale]),
      [[habit, DUE]],
    );
    expect(result.picks.map((pick) => [pick.goal.id, pick.reason, pick.habit])).toEqual([
      [overdue.id, 'overdue', false],
      [dueToday.id, 'due_soon', false],
      [habit.id, 'habit_due', true],
      [tomorrow.id, 'due_soon', false],
      [stale.id, 'stale', false],
    ]);
    expect(result.picks[2]).toMatchObject({ days_left: null, done_today: false, start_pct: 40 });
  });

  it('keeps a habit checked today as done and leaves out one that is not due today', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const checked = goal('action', sub, { progress_pct: 10 });
    const off = goal('action', sub, { progress_pct: 10 });
    const weekMet = goal('action', sub, { progress_pct: 10 });
    const open = goal('action', sub, { progress_pct: 20 });
    const result = withHabits(
      [core, sub, checked, off, weekMet, open],
      [
        [checked, CHECKED],
        [off, OFF],
        [weekMet, WEEK_MET],
      ],
      [fresh(open)],
    );
    expect(ids(result)).toEqual([checked.id, open.id]);
    expect(result.picks[0]).toMatchObject({ reason: 'habit_due', done_today: true, habit: true });
    expect(result.done_count).toBe(1);
    expect(result.state).toBe('active');
  });

  /** Eight areas with two habits each, and ordinary goals in the first areas. */
  function habitBoard(ordinary: Partial<GoalNode>[]) {
    const core = goal('core', null);
    const subs = Array.from({ length: 8 }, () => goal('sub', core));
    const habits = subs.flatMap((sub) => [goal('action', sub), goal('action', sub)]);
    const others = ordinary.map((values, index) => goal('action', subs[index]!, values));
    return { all: [core, ...subs, ...habits, ...others], habits, others };
  }
  const kinds = (result: TodayPicks<GoalNode>) =>
    result.picks.map((pick) => (pick.habit ? 'habit' : 'goal'));

  it('keeps places for goals that are not habits: 1 of up to 4, 2 of 5, two fifths beyond', () => {
    expect([1, 2, 3, 4, 5, 7, 8, 10].map(placesForGoals)).toEqual([1, 1, 1, 1, 2, 2, 3, 4]);
    const { all, habits } = habitBoard([{}, {}, {}, {}, {}]);
    const due = habits.map((habit): [GoalNode, TodayHabit] => [habit, DUE]);
    for (const limit of [3, 4, 5, 8, 10]) {
      const result = withHabits(all, due, [], limit);
      expect(result.picks).toHaveLength(limit);
      expect(kinds(result).filter((kind) => kind === 'goal')).toHaveLength(placesForGoals(limit));
      expect(kinds(result)[0]).toBe('habit');
    }
    // Without a limit nothing is left out: reminders read the list that way.
    expect(withHabits(all, due, [], Number.POSITIVE_INFINITY).picks).toHaveLength(21);
  });

  it('leaves no place empty when there are fewer such goals, or fewer habits', () => {
    const one = habitBoard([{}]);
    const due = (habits: GoalNode[]) => habits.map((habit): [GoalNode, TodayHabit] => [habit, DUE]);
    expect(kinds(withHabits(one.all, due(one.habits)))).toEqual([
      ...Array.from({ length: 4 }, () => 'habit'),
      'goal',
    ]);
    const none = habitBoard([]);
    expect(kinds(withHabits(none.all, due(none.habits)))).toHaveLength(5);
    const few = habitBoard([{}, {}, {}, {}, {}]);
    const [first, ...rest] = few.habits;
    const states: [GoalNode, TodayHabit][] = [
      [first!, DUE],
      ...rest.map((habit): [GoalNode, TodayHabit] => [habit, OFF]),
    ];
    expect(kinds(withHabits(few.all, states))).toEqual(['habit', 'goal', 'goal', 'goal', 'goal']);
  });

  it('gives those places to goals with a near date first, in the usual order', () => {
    const list = (target_date: string) => {
      const { all, habits, others } = habitBoard([{}, { progress_pct: 50 }, { target_date }]);
      const due = habits.map((habit): [GoalNode, TodayHabit] => [habit, DUE]);
      const result = withHabits(all, due, [], 4);
      expect(kinds(result).filter((kind) => kind === 'goal')).toHaveLength(1);
      return ids(result).indexOf(others[2]!.id);
    };
    // Overdue ranks before habits, tomorrow after them.
    expect(list('2027-03-13')).toBe(0);
    expect(list('2027-03-16')).toBe(3);
  });

  it('keeps a started goal in the only such place, and a new one next to it when there are two', () => {
    const { all, habits, others } = habitBoard([{}, { progress_pct: 50 }, { progress_pct: 60 }]);
    const due = habits.map((habit): [GoalNode, TodayHabit] => [habit, DUE]);
    const logs = [fresh(others[1]!), fresh(others[2]!)];
    expect(ids(withHabits(all, due, logs, 4)).at(-1)).toBe(others[2]!.id);
    expect(ids(withHabits(all, due, logs, 5)).slice(-2)).toEqual([others[2]!.id, others[0]!.id]);
  });

  it('shows the same list all day, whatever is checked or finished', () => {
    const { all, habits, others } = habitBoard([{}, {}, {}, {}]);
    const list = (checked: number, done: boolean) =>
      withHabits(
        all.map((item) =>
          done && item === others[0] ? { ...item, progress_pct: 100, status: 'done' } : item,
        ),
        habits.map((habit, index): [GoalNode, TodayHabit] => [
          habit,
          index < checked ? CHECKED : DUE,
        ]),
        done ? [log(others[0]!, 0, 100, at(TODAY))] : [],
        4,
      );
    const morning = list(0, false);
    for (const checked of [1, 3, 16]) {
      expect(ids(list(checked, false))).toEqual(ids(morning));
      // The checked habits stay to be undone; the goal still open has its place.
      expect(list(checked, false).picks.at(-1)).toMatchObject({ habit: false, done_today: false });
    }
    expect(ids(list(16, true))).toEqual(ids(morning));
  });

  it('counts a habit as open only while it is due, and never as a brand-new board', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const done = goal('action', sub, { progress_pct: 100 });
    const habit = goal('action', sub);
    expect(withHabits([core, sub, done, habit], [[habit, DUE]]).state).toBe('active');
    expect(withHabits([core, sub, done, habit], [[habit, CHECKED]])).toMatchObject({
      state: 'all_done',
      done_count: 1,
    });
    expect(withHabits([core, sub, done, habit], [[habit, OFF]])).toMatchObject({
      state: 'all_done',
      picks: [],
    });
    // Untouched goals plus one habit: the ordinary rule, not "first steps".
    const first = goal('action', sub);
    const fresh0 = withHabits([core, sub, first, habit], [[habit, DUE]]);
    expect(fresh0.state).toBe('active');
    expect(reasons(fresh0)).toEqual(['habit_due', 'not_started']);
  });

  it('builds the habit states of a board from its rules and checks', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const daily = goal('action', sub);
    const weekly = goal('action', sub);
    const tuesdays = goal('action', sub);
    const version = { weekdays: null, times_per_week: null };
    // 2027-03-15 is a Monday.
    const states = summarizeHabits(
      [
        { ...version, goal_node_id: daily.id, effective_from: '2027-03-01', kind: 'daily' },
        {
          ...version,
          goal_node_id: weekly.id,
          effective_from: '2027-03-01',
          kind: 'weekly_count',
          times_per_week: 2,
        },
        {
          ...version,
          goal_node_id: tuesdays.id,
          effective_from: '2027-03-01',
          kind: 'weekdays',
          weekdays: [2],
        },
      ],
      [{ goal_node_id: daily.id, check_date: TODAY }],
      { year: 2027, period_end: null },
      TODAY,
    );
    expect(states.get(daily.id)).toMatchObject({ scheduled: true, checked: true, due: false });
    expect(states.get(weekly.id)).toMatchObject({ due: true, week_done: 0, week_target: 2 });
    expect(states.get(tuesdays.id)).toMatchObject({ scheduled: false, due: false });
    expect(states.has(core.id)).toBe(false);
    const result = pickTodayGoals({
      goals: [core, sub, daily, weekly, tuesdays],
      activity: summarizeActivity([], TODAY, KST),
      today: TODAY,
      utcOffsetMinutes: KST,
      habits: states,
    });
    expect(ids(result)).toEqual([daily.id, weekly.id]);
  });

  it('does not let an undo log move "last touched"', () => {
    const core = goal('core', null);
    const sub = goal('sub', core);
    const target = goal('action', sub, { progress_pct: 30 });
    const real = log(target, 0, 30, at('2027-03-01'));
    const undo = { ...log(target, 50, 30, at('2027-03-14')), is_undo: true };
    const activity = summarizeActivity([real, undo], TODAY, KST);
    expect(activity.lastProgressAt.get(target.id)).toBe(real.logged_at);
    // Today's undo logs still explain the start-of-day progress.
    const todayUndo = { ...log(target, 50, 30, at(TODAY, '09:00:00')), is_undo: true };
    expect(summarizeActivity([todayUndo], TODAY, KST).todayLogs).toEqual([todayUndo]);
    expect(run([core, sub, target], [real, undo]).picks[0]).toMatchObject({
      reason: 'stale',
      days_untouched: 14,
    });
  });
});

describe('a plan whose items were chosen', () => {
  const rule = (target: GoalNode, start: string, rest: object = {}) => ({
    goal_node_id: target.id,
    effective_from: start,
    kind: 'daily' as const,
    weekdays: null,
    times_per_week: null,
    ...rest,
  });

  it('lists every item, also when nothing was started', () => {
    const fixture = board(3, [4, 3, 1]);
    const input = {
      goals: fixture.nodes,
      activity: summarizeActivity([], TODAY, KST),
      today: TODAY,
      utcOffsetMinutes: KST,
      limit: 2,
    };
    expect(pickTodayGoals(input).picks).toHaveLength(2);
    const all = pickTodayGoals({ ...input, all: true });
    expect(all.picks).toHaveLength(8);
    expect(all.state).toBe('active');
  });

  it('offers the first day’s habits before the start, once the plan was made', () => {
    const daily = goal('action', null);
    const weekend = goal('action', null);
    const plan = { year: 2027, period_start: '2027-03-17', period_end: null };
    const rules = [
      rule(daily, '2027-03-17'),
      rule(weekend, '2027-03-17', { kind: 'weekdays', weekdays: [6, 7] }),
    ];
    const at = (madeOn?: string, checks: { goal_node_id: string; check_date: string }[] = []) =>
      summarizeHabits(rules, checks, plan, TODAY, madeOn);
    expect(at().get(daily.id)).toMatchObject({ scheduled: false, due: false });
    expect(at('2027-03-16').get(daily.id)).toMatchObject({ scheduled: false });
    expect(at(TODAY).get(daily.id)).toMatchObject({ date: TODAY, due: true, checked: false });
    expect(at(TODAY).get(weekend.id)).toMatchObject({ scheduled: false, due: false });
    const check = { goal_node_id: daily.id, check_date: TODAY };
    expect(at(TODAY, [check]).get(daily.id)).toMatchObject({ due: false, checked: true });
  });
});
