import type {
  Board,
  Cell,
  GoalLevel,
  GoalNode,
  GoalRepeatRule,
  GoalStatus,
  HabitCheck,
  ProgressLog,
} from '@blueprint/shared-types';
import { countDoneThisWeek } from '@blueprint/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  DONE_TODAY_TEXT,
  HABIT_CHECKED_TEXT,
  HABIT_DONE_TODAY_TEXT,
  HOME_TODAY_LOG_LIMIT,
  buildHomeModel,
  createBoardsApi,
  createHabitsApi,
  createTodayApi,
  describeChange,
  describeReason,
  deviceClock,
  recentChanges,
  startOfLocalDay,
  type BoardDetail,
  type HomeHabits,
  type RecentChange,
  type TodayClock,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CREATED = '2027-01-01T00:00:00+00:00';
const USER = uuid(900);
const BOARD = uuid(1);
const CLOCK: TodayClock = {
  now: '2027-03-15T03:00:00.000Z',
  today: '2027-03-15',
  utcOffsetMinutes: 540,
};
const at = (date: string, time = '12:00:00') => `${date}T${time}+09:00`;

function board(overrides: Partial<Board> = {}): Board {
  return {
    id: BOARD,
    user_id: USER,
    title: '2027 계획',
    year: 2027,
    period_start: null,
    period_end: null,
    theme_color: null,
    is_archived: false,
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

interface Row {
  goal: GoalNode;
  cell: Cell;
}

/** A goal and its mandalart cell (cell id = goal id + 500). */
function goal(
  n: number,
  level: GoalLevel,
  parent: number | null,
  position: number,
  progress = 0,
  extra: Partial<Pick<GoalNode, 'target_date' | 'title'>> = {},
): Row {
  const status: GoalStatus = progress >= 100 ? 'done' : progress > 0 ? 'in_progress' : 'todo';
  const shared = {
    board_id: BOARD,
    level,
    title: extra.title ?? `목표 ${n}`,
    memo: null,
    color: null,
    status,
    progress_pct: progress,
    target_date: extra.target_date ?? null,
    position_index: position,
    updated_at: CREATED,
    updated_by: 'user',
  } as const;
  return {
    goal: {
      ...shared,
      id: uuid(n),
      user_id: USER,
      parent_goal_id: parent === null ? null : uuid(parent),
      period: null,
      created_at: CREATED,
    },
    cell: {
      ...shared,
      id: uuid(n + 500),
      goal_node_id: uuid(n),
      parent_cell_id: parent === null ? null : uuid(parent + 500),
    },
  };
}

function detailOf(rows: Row[], boardRow: Board = board()): BoardDetail {
  return {
    board: boardRow,
    views: [],
    goals: rows.map((row) => row.goal),
    cells: rows.map((row) => row.cell),
  };
}

let logSequence = 0;
function log(
  goalNumber: number,
  previous_pct: number,
  new_pct: number,
  logged_at: string,
  extra: Partial<Pick<ProgressLog, 'habit_date' | 'habit_checked' | 'is_undo'>> = {},
) {
  logSequence += 1;
  return {
    id: uuid(7000 + logSequence),
    cell_id: uuid(goalNumber + 500),
    goal_node_id: uuid(goalNumber),
    delta_note: null,
    previous_pct,
    new_pct,
    source: 'web',
    habit_date: null,
    habit_checked: null,
    is_undo: false,
    logged_at,
    ...extra,
  } satisfies ProgressLog;
}

function rule(
  goalNumber: number,
  effective_from: string,
  shape: Partial<Pick<GoalRepeatRule, 'kind' | 'weekdays' | 'times_per_week'>> = {},
): GoalRepeatRule {
  return {
    id: uuid(8000 + goalNumber),
    user_id: USER,
    board_id: BOARD,
    goal_node_id: uuid(goalNumber),
    effective_from,
    kind: 'daily',
    weekdays: null,
    times_per_week: null,
    created_at: CREATED,
    ...shape,
  };
}

function check(goalNumber: number, check_date: string): HabitCheck {
  return {
    id: uuid(9000 + goalNumber * 40 + Number(check_date.slice(8))),
    user_id: USER,
    board_id: BOARD,
    goal_node_id: uuid(goalNumber),
    check_date,
    source: 'app',
    created_at: CREATED,
  };
}

/**
 * Core 10 (35%) with two areas. "건강" (11): 21 due tomorrow, 22 at 60%
 * untouched since March 1, 23 completed today. "커리어" (12): 31 at 20%
 * changed yesterday, 32 not started.
 */
function sample(): { detail: BoardDetail; logs: ProgressLog[] } {
  const rows = [
    goal(10, 'core', null, 4, 35),
    goal(11, 'sub', 10, 0, 53, { title: '건강' }),
    goal(12, 'sub', 10, 1, 10, { title: '커리어' }),
    goal(21, 'action', 11, 0, 0, { target_date: '2027-03-16', title: '건강검진 예약' }),
    goal(22, 'action', 11, 1, 60, { title: '주 3회 달리기' }),
    goal(23, 'action', 11, 2, 100, { title: '운동화 사기' }),
    goal(31, 'action', 12, 0, 20, { title: '이력서 고치기' }),
    goal(32, 'action', 12, 1, 0, { title: '포트폴리오 정리' }),
  ];
  logSequence = 0;
  const logs = [
    log(23, 50, 100, at('2027-03-15', '09:30:00')),
    log(31, 20, 20, at('2027-03-15', '09:00:00')),
    log(31, 10, 20, at('2027-03-14')),
    log(31, 0, 10, at('2027-03-13')),
    log(23, 0, 50, at('2027-03-10')),
    log(22, 30, 60, at('2027-03-01')),
    log(22, 0, 30, at('2027-02-20')),
  ];
  return { detail: detailOf(rows), logs };
}

describe('home model', () => {
  it('lists today picks with a reason in plain Korean', () => {
    const { detail, logs } = sample();
    const home = buildHomeModel(detail, logs, CLOCK);
    expect(home.state).toBe('active');
    expect(home.progress_pct).toBe(35);
    expect(home.done_count).toBe(1);
    expect(
      home.picks.map((pick) => [pick.title, pick.area_title, pick.reason_text, pick.done]),
    ).toEqual([
      ['건강검진 예약', '건강', '내일까지예요', false],
      ['주 3회 달리기', '건강', '14일째 그대로예요', false],
      ['운동화 사기', '건강', DONE_TODAY_TEXT, true],
      ['이력서 고치기', '커리어', '20%까지 왔어요', false],
      ['포트폴리오 정리', '커리어', '아직 시작 전이에요', false],
    ]);
    expect(home.picks[0]).toMatchObject({
      goal_id: uuid(21),
      cell_id: uuid(521),
      progress_pct: 0,
      reason: 'due_soon',
      days_left: 1,
    });
  });

  it('gives the same model whatever order the rows arrive in', () => {
    const { detail, logs } = sample();
    const shuffled: BoardDetail = {
      ...detail,
      goals: [...detail.goals].reverse(),
      cells: [...detail.cells].reverse(),
    };
    expect(buildHomeModel(shuffled, [...logs].reverse(), CLOCK)).toEqual(
      buildHomeModel(detail, logs, CLOCK),
    );
  });

  it('shows the first steps of a brand-new board', () => {
    const rows = [goal(10, 'core', null, 4)];
    for (let area = 0; area < 4; area += 1) {
      rows.push(goal(11 + area, 'sub', 10, area));
      rows.push(goal(100 + area * 10, 'action', 11 + area, 0));
      rows.push(goal(101 + area * 10, 'action', 11 + area, 1));
    }
    const home = buildHomeModel(detailOf(rows), [], CLOCK);
    expect(home.state).toBe('first_steps');
    expect(home.picks.map((pick) => pick.goal_id)).toEqual([uuid(100), uuid(110), uuid(120)]);
    expect(home.picks.every((pick) => pick.reason_text === '여기서부터 시작해 봐요')).toBe(true);
    expect(home.recent).toEqual([]);
  });

  it('has no picks for an archived board, and still shows its progress', () => {
    const { detail, logs } = sample();
    const home = buildHomeModel({ ...detail, board: board({ is_archived: true }) }, logs, CLOCK);
    expect(home).toMatchObject({ state: 'archived', picks: [], progress_pct: 35 });
  });

  it('survives a board without a core goal or without actions', () => {
    const home = buildHomeModel(detailOf([]), [], CLOCK);
    expect(home).toMatchObject({ state: 'no_actions', picks: [], progress_pct: 0, recent: [] });
  });

  it('passes a custom limit on', () => {
    const { detail, logs } = sample();
    expect(buildHomeModel(detail, logs, CLOCK, 2).picks).toHaveLength(2);
  });

  it('phrases every reason', () => {
    const base = { days_left: null, days_untouched: null, start_pct: 0 };
    expect(describeReason({ ...base, reason: 'overdue', days_left: -3 })).toBe(
      '기한이 3일 지났어요',
    );
    expect(describeReason({ ...base, reason: 'due_soon', days_left: 0 })).toBe('오늘까지예요');
    expect(describeReason({ ...base, reason: 'due_soon', days_left: 1 })).toBe('내일까지예요');
    expect(describeReason({ ...base, reason: 'due_soon', days_left: 5 })).toBe('5일 남았어요');
    expect(describeReason({ ...base, reason: 'stale', days_untouched: 9 })).toBe(
      '9일째 그대로예요',
    );
    expect(describeReason({ ...base, reason: 'stale' })).toBe('한동안 그대로예요');
    expect(describeReason({ ...base, reason: 'in_progress', start_pct: 40 })).toBe(
      '40%까지 왔어요',
    );
    expect(describeReason({ ...base, reason: 'not_started' })).toBe('아직 시작 전이에요');
    expect(describeReason({ ...base, reason: 'first_step' })).toBe('여기서부터 시작해 봐요');
    expect(describeReason({ ...base, reason: 'habit_due' })).toBe('오늘 하는 날이에요');
    expect(describeReason({ ...base, reason: 'habit_due' }, { week_done: 1, week_target: 3 })).toBe(
      '이번 주 3번 중 1번 했어요',
    );
  });
});

describe('habits on the home', () => {
  // 2027-03-15 is a Monday. 22 repeats daily, 31 on Tuesdays and Thursdays,
  // 32 three times a week.
  function habits(checks: HabitCheck[] = []): HomeHabits {
    return {
      rules: [
        rule(22, '2027-03-01'),
        rule(31, '2027-03-01', { kind: 'weekdays', weekdays: [2, 4] }),
        rule(32, '2027-03-01', { kind: 'weekly_count', times_per_week: 3 }),
      ],
      checks,
    };
  }

  it('picks a habit that is scheduled today and not checked yet, with the due-today group', () => {
    const { detail, logs } = sample();
    const home = buildHomeModel(detail, logs, CLOCK, undefined, habits());
    expect(
      home.picks.map((pick) => [pick.title, pick.kind, pick.reason, pick.reason_text]),
    ).toEqual([
      // Due today comes before due tomorrow.
      ['주 3회 달리기', 'habit', 'habit_due', '오늘 하는 날이에요'],
      ['포트폴리오 정리', 'habit', 'habit_due', '이번 주 3번 중 0번 했어요'],
      ['건강검진 예약', 'goal', 'due_soon', '내일까지예요'],
      ['운동화 사기', 'goal', 'in_progress', DONE_TODAY_TEXT],
    ]);
    // An overdue goal still comes first.
    const dueToday = buildHomeModel(
      {
        ...detail,
        goals: detail.goals.map((row) =>
          row.id === uuid(21) ? { ...row, target_date: '2027-03-12' } : row,
        ),
      },
      logs,
      CLOCK,
      undefined,
      habits(),
    );
    expect(dueToday.picks.map((pick) => pick.reason).slice(0, 2)).toEqual(['overdue', 'habit_due']);
  });

  it('orders habits by urgency, counts the ones not shown and notes a short first week', () => {
    const { detail, logs } = sample();
    // Tuesday: 31 has its fixed day. 32 began today, seven times a week.
    const tuesday: TodayClock = { ...CLOCK, now: '2027-03-16T03:00:00.000Z', today: '2027-03-16' };
    const week = habits();
    week.rules[2] = rule(32, '2027-03-16', { kind: 'weekly_count', times_per_week: 7 });
    const home = buildHomeModel(detail, logs, tuesday, 2, week);
    // 21 is a goal due today and keeps its place.
    expect(home.picks.map((pick) => pick.goal_id)).toEqual([uuid(21), uuid(31)]);
    expect(home.due_habits_not_shown).toBe(2);
    const all = buildHomeModel(detail, logs, tuesday, 10, week);
    expect(all.due_habits_not_shown).toBe(0);
    const notes = all.picks.filter((pick) => pick.week_note !== null);
    expect(notes.map((pick) => [pick.goal_id, pick.week_note])).toEqual([
      [uuid(32), '이번 주는 6번만 하면 돼요'],
    ]);
    // The order of the shown picks survives a check.
    const checked = log(31, 20, 21, at('2027-03-16', '08:00:00'), {
      habit_date: '2027-03-16',
      habit_checked: true,
    });
    week.checks = [check(31, '2027-03-16')];
    const after = buildHomeModel(detail, [...logs, checked], tuesday, 2, week);
    expect(after.picks.map((pick) => pick.goal_id)).toEqual(home.picks.map((pick) => pick.goal_id));
  });

  it('never offers +10% for a habit, and not for a finished pick', () => {
    const { detail, logs } = sample();
    const home = buildHomeModel(detail, logs, CLOCK, undefined, habits());
    expect(home.picks.map((pick) => [pick.kind, pick.done, pick.can_add_progress])).toEqual([
      ['habit', false, false],
      ['habit', false, false],
      ['goal', false, true],
      ['goal', true, false],
    ]);
    expect(home.picks.map((pick) => pick.habit_week)).toEqual([
      null,
      { done: 0, target: 3 },
      null,
      null,
    ]);
  });

  it('keeps a habit checked today in place as done, and leaves out one that is not due', () => {
    const { detail, logs } = sample();
    const home = buildHomeModel(detail, logs, CLOCK, undefined, habits([check(22, '2027-03-15')]));
    const running = home.picks.find((pick) => pick.goal_id === uuid(22))!;
    expect(running).toMatchObject({ kind: 'habit', done: true, can_add_progress: false });
    expect(running.reason_text).toBe(HABIT_DONE_TODAY_TEXT);
    expect(home.done_count).toBe(2);
    // 31 repeats on Tuesday and Thursday: not in Monday's list at all.
    expect(home.picks.some((pick) => pick.goal_id === uuid(31))).toBe(false);

    // Thursday: 32 already has its three checks this week, 31 is due.
    const thursday: TodayClock = { ...CLOCK, now: '2027-03-18T03:00:00.000Z', today: '2027-03-18' };
    const later = buildHomeModel(
      detail,
      [],
      thursday,
      undefined,
      habits([check(32, '2027-03-15'), check(32, '2027-03-16'), check(32, '2027-03-17')]),
    );
    expect(later.picks.some((pick) => pick.goal_id === uuid(32))).toBe(false);
    expect(later.picks.find((pick) => pick.goal_id === uuid(31))).toMatchObject({
      kind: 'habit',
      reason: 'habit_due',
      done: false,
    });
  });

  it('lists a habit check as a recent change and hides one that was unchecked', () => {
    const { detail } = sample();
    logSequence = 100;
    const checked = log(22, 60, 61, at('2027-03-15', '08:00:00'), {
      habit_date: '2027-03-15',
      habit_checked: true,
    });
    const samePct = log(32, 0, 0, at('2027-03-15', '08:30:00'), {
      habit_date: '2027-03-15',
      habit_checked: true,
    });
    const home = buildHomeModel(detail, [checked, samePct], CLOCK, undefined, habits());
    expect(home.recent.map((change) => [change.title, change.kind, change.text])).toEqual([
      ['포트폴리오 정리', 'habit', HABIT_CHECKED_TEXT],
      ['주 3회 달리기', 'habit', HABIT_CHECKED_TEXT],
    ]);
    expect(home.recent.map((change) => [change.habit_date, change.undoable])).toEqual([
      ['2027-03-15', true],
      ['2027-03-15', true],
    ]);

    const unchecked = log(22, 61, 60, at('2027-03-15', '09:00:00'), {
      habit_date: '2027-03-15',
      habit_checked: false,
    });
    const after = buildHomeModel(detail, [checked, samePct, unchecked], CLOCK, undefined, habits());
    expect(after.recent.map((change) => change.goal_id)).toEqual([uuid(32)]);
    // A goal that stopped repeating: its old check can no longer be unchecked.
    expect(recentChanges(detail, [checked])[0]).toMatchObject({ kind: 'habit', undoable: false });
  });
});

describe('undo logs', () => {
  it('hides an undo and the change it took back, and re-offers the change before', () => {
    const { detail } = sample();
    logSequence = 200;
    // 31 is at 20%: 0 -> 10, 10 -> 20, 20 -> 40, then the last one undone.
    const logs = [
      log(31, 0, 10, at('2027-03-13')),
      log(31, 10, 20, at('2027-03-14')),
      log(31, 20, 40, at('2027-03-15', '09:00:00')),
      log(31, 40, 20, at('2027-03-15', '09:01:00'), { is_undo: true }),
    ];
    const recent = recentChanges(detail, logs);
    expect(recent.map((change) => [change.text, change.undoable])).toEqual([
      ['10% → 20%', true],
      ['0% → 10%', false],
    ]);
  });

  it('does not count an undo as the goal being touched', () => {
    const { detail } = sample();
    logSequence = 300;
    // 22 (60%) was last really changed on March 1; an undo pair on March 14
    // must not make it look fresh.
    const logs = [
      log(22, 30, 60, at('2027-03-01')),
      log(22, 60, 70, at('2027-03-14', '10:00:00')),
      log(22, 70, 60, at('2027-03-14', '10:01:00'), { is_undo: true }),
    ];
    const pick = buildHomeModel(detail, logs, CLOCK).picks.find(
      (item) => item.goal_id === uuid(22),
    )!;
    // The undone change itself still counts (it happened); the undo does not.
    expect(pick).toMatchObject({ reason: 'in_progress', days_untouched: 1 });
    const onlyUndo = buildHomeModel(detail, [logs[0]!, logs[2]!], CLOCK).picks.find(
      (item) => item.goal_id === uuid(22),
    )!;
    expect(onlyUndo).toMatchObject({ reason: 'stale', days_untouched: 14 });
  });
});

describe('recent changes', () => {
  it('shows the four latest progress changes, newest first, without note-only logs', () => {
    const { detail, logs } = sample();
    const recent = buildHomeModel(detail, logs, CLOCK).recent;
    expect(recent.map((change) => [change.title, change.text])).toEqual([
      ['운동화 사기', '완료했어요'],
      ['이력서 고치기', '10% → 20%'],
      ['이력서 고치기', '0% → 10%'],
      ['운동화 사기', '0% → 50%'],
    ]);
    expect(recent[0]).toMatchObject({ goal_id: uuid(23), cell_id: uuid(523), previous_pct: 50 });
  });

  it('lets only the newest change of a goal be undone', () => {
    const { detail, logs } = sample();
    const recent = buildHomeModel(detail, logs, CLOCK).recent;
    expect(recent.map((change) => change.undoable)).toEqual([true, true, false, false]);
  });

  it('does not offer undo when the goal has changed since; a goal needs no cell', () => {
    const { detail, logs } = sample();
    // Progress was changed by something the log window does not show.
    const moved: BoardDetail = {
      ...detail,
      goals: detail.goals.map((row) => (row.id === uuid(31) ? { ...row, progress_pct: 45 } : row)),
      cells: detail.cells.filter((cell) => cell.goal_node_id !== uuid(23)),
    };
    const recent = recentChanges(moved, logs);
    expect(recent.map((change) => change.undoable)).toEqual([true, false, false, false]);
    expect(recent[0]!.cell_id).toBeNull();
  });

  it('skips logs of goals that are no longer on the board', () => {
    const { detail, logs } = sample();
    const without: BoardDetail = {
      ...detail,
      goals: detail.goals.filter((row) => row.id !== uuid(23)),
    };
    expect(recentChanges(without, logs, 10).map((change) => change.goal_id)).toEqual([
      uuid(31),
      uuid(31),
      uuid(22),
      uuid(22),
    ]);
  });

  it('describes a change', () => {
    expect(describeChange({ previous_pct: 90, new_pct: 100 })).toBe('완료했어요');
    expect(describeChange({ previous_pct: 100, new_pct: 50 })).toBe('100% → 50%');
  });
});

describe('device clock', () => {
  it('derives the local date and offset from the device time zone', () => {
    const date = new Date('2027-03-14T15:30:00Z');
    const clock = deviceClock(date);
    expect(clock.now).toBe('2027-03-14T15:30:00.000Z');
    expect(clock.utcOffsetMinutes).toBe(-date.getTimezoneOffset());
    const dateAt = (moment: Date) =>
      [
        moment.getFullYear(),
        String(moment.getMonth() + 1).padStart(2, '0'),
        String(moment.getDate()).padStart(2, '0'),
      ].join('-');
    // A day lasts until 4 a.m. local time.
    const early = new Date(2027, 2, 15, 3, 59);
    expect(deviceClock(early).today).toBe('2027-03-14');
    expect(deviceClock(new Date(2027, 2, 15, 4, 0)).today).toBe('2027-03-15');
    expect(startOfLocalDay(deviceClock(early))).toBe(new Date(2027, 2, 14, 4, 0).toISOString());
    expect(clock.today).toBe(dateAt(new Date(date.getTime() - 4 * 60 * 60 * 1000)));
  });
});

describe('today api', () => {
  function fake(results: Record<string, unknown> = {}) {
    const calls: { target: string; method: string; args: unknown[] }[] = [];
    const builder = (table: string) => {
      const result = results[table] ?? { data: [], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'gte', 'lte', 'order', 'limit']) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ target: table, method, args });
          return chain;
        };
      }
      chain.maybeSingle = async () => result;
      chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
      return chain;
    };
    const client = {
      from: builder,
      rpc: async (fn: string, args: unknown) => {
        calls.push({ target: fn, method: 'rpc', args: [args] });
        return results[fn] ?? { data: null, error: null };
      },
    } as unknown as SupabaseClient;
    const api = createTodayApi(
      client,
      createBoardsApi(client, 'app'),
      createHabitsApi(client, 'app'),
    );
    return { api, calls };
  }

  const DAY_START = '2027-03-14T15:00:00.000Z';
  const habitRules = [rule(32, '2027-03-01')];

  /** The server as the two reads see it: today's logs, and the latest older change per goal. */
  function served(extra: Record<string, unknown> = {}) {
    const { detail, logs } = sample();
    const todays = logs.filter((entry) => Date.parse(entry.logged_at) >= Date.parse(DAY_START));
    const latest = [logs[2]!, logs[4]!, logs[5]!];
    return {
      detail,
      logs: [...todays, ...latest],
      ...fake({
        boards: { data: detail.board, error: null },
        goal_nodes: { data: detail.goals, error: null },
        cells: { data: detail.cells, error: null },
        // The join adds a column the schema does not know; it must not break parsing.
        progress_logs: {
          data: todays.map((entry) => ({ ...entry, goal_nodes: { board_id: BOARD } })),
          error: null,
        },
        goal_last_progress_logs: { data: latest, error: null },
        goal_repeat_rules: { data: habitRules, error: null },
        ...extra,
      }),
    };
  }

  it('finds the instant the local day began', () => {
    expect(startOfLocalDay(CLOCK)).toBe(DAY_START);
    expect(startOfLocalDay({ today: '2027-03-15', utcOffsetMinutes: -300 })).toBe(
      '2027-03-15T05:00:00.000Z',
    );
    expect(() => startOfLocalDay({ today: 'today', utcOffsetMinutes: 0 })).toThrow();
  });

  it('builds the home from server rows only, habits included', async () => {
    const { api, detail, logs } = served();
    const home = await api.getHome(BOARD, CLOCK);
    expect(home).toEqual(
      buildHomeModel(detail, logs, CLOCK, undefined, { rules: habitRules, checks: [] }),
    );
    expect(home!.picks.find((pick) => pick.goal_id === uuid(32))).toMatchObject({ kind: 'habit' });
  });

  it('reads history in two bounded steps: today, and the latest change per goal', async () => {
    const { api, calls } = served();
    await api.getHome(BOARD, CLOCK);
    const logCalls = calls.filter((call) => call.target === 'progress_logs');
    expect(logCalls.map((call) => [call.method, ...call.args])).toEqual([
      ['select', '*, goal_nodes!inner(board_id)'],
      ['eq', 'goal_nodes.board_id', BOARD],
      ['gte', 'logged_at', DAY_START],
      ['order', 'logged_at', { ascending: false }],
      ['limit', HOME_TODAY_LOG_LIMIT],
    ]);
    expect(calls.filter((call) => call.method === 'rpc')).toEqual([
      {
        target: 'goal_last_progress_logs',
        method: 'rpc',
        args: [{ p_board_id: BOARD, p_before: DAY_START }],
      },
    ]);
    // This week's checks: Monday 15 to Sunday 21 March.
    const checkCalls = calls.filter((call) => call.target === 'habit_checks');
    expect(checkCalls.map((call) => [call.method, ...call.args])).toContainEqual([
      'gte',
      'check_date',
      '2027-03-15',
    ]);
    expect(checkCalls.map((call) => [call.method, ...call.args])).toContainEqual([
      'lte',
      'check_date',
      '2027-03-21',
    ]);
  });

  it('hands over the logs it read, for the count of this week', async () => {
    const { api, calls } = served();
    const home = (await api.openHome(BOARD, CLOCK))!;
    expect(home.logs.length).toBeGreaterThan(0);
    expect(calls.filter((call) => call.method === 'rpc')).toHaveLength(1);
    const { today, utcOffsetMinutes } = CLOCK;
    const { rules, checks } = home.week;
    const input = { goals: home.detail.goals, logs: home.logs, rules, checks, today };
    // Only "운동화 사기" was finished; no habit was checked.
    expect(countDoneThisWeek({ ...input, utcOffsetMinutes })).toBe(1);
  });

  it('returns null for a board that does not exist', async () => {
    expect(
      await fake({ boards: { data: null, error: null } }).api.getHome(BOARD, CLOCK),
    ).toBeNull();
    const malformed = fake();
    expect(await malformed.api.getHome('x', CLOCK)).toBeNull();
    expect(malformed.calls).toEqual([]);
  });

  it('maps a failing read to an app error', async () => {
    const failing = { data: null, error: { message: 'Failed to fetch' } };
    await expect(
      served({ progress_logs: failing }).api.getHome(BOARD, CLOCK),
    ).rejects.toMatchObject({ code: 'offline' });
    await expect(
      served({ goal_last_progress_logs: failing }).api.getHome(BOARD, CLOCK),
    ).rejects.toMatchObject({ code: 'offline' });
  });

  it('completes a goal and adds ten points through update_progress', async () => {
    const saved = goal(22, 'action', 11, 1, 70).cell;
    const { api, calls } = fake({ update_progress: { data: saved, error: null } });
    const pick = (progress_pct: number) => ({
      kind: 'goal' as const,
      goal_id: saved.goal_node_id,
      cell_id: saved.id,
      progress_pct,
      can_add_progress: true,
    });
    await api.completeGoal(pick(60), CLOCK);
    await api.addProgress(pick(60));
    await api.addProgress(pick(95));
    await api.addProgress(pick(40), 25);
    const sent = calls.map((call) => call.args[0] as Record<string, unknown>);
    expect(calls.every((call) => call.target === 'update_progress')).toBe(true);
    expect(sent[0]).toEqual({
      p_cell_id: saved.id,
      p_progress_pct: null,
      p_status: 'done',
      p_note: null,
      p_source: 'app',
    });
    expect(sent.slice(1).map((args) => [args.p_progress_pct, args.p_status])).toEqual([
      [70, null],
      [100, null],
      [65, null],
    ]);
    // Ordinary writes never carry the undo flag.
    expect(sent.every((args) => !('p_is_undo' in args))).toBe(true);
  });

  it('takes a completion back to the progress from before it, as an undo', async () => {
    const saved = goal(22, 'action', 11, 1, 70).cell;
    const done = { ...sample().logs[0]!, habit_date: null, habit_checked: null, is_undo: false };
    const pick = { kind: 'goal' as const, goal_id: saved.goal_node_id, cell_id: saved.id };
    const withHistory = (previous_pct: number) =>
      fake({
        progress_logs: { data: [{ ...done, previous_pct, new_pct: 100 }], error: null },
        update_progress: { data: saved, error: null },
      });
    const sentBy = async (previous: number) => {
      const { api, calls } = withHistory(previous);
      await api.uncompleteGoal(pick, CLOCK);
      return calls.find((call) => call.target === 'update_progress')!.args[0];
    };
    expect(await sentBy(70)).toMatchObject({ p_progress_pct: 70, p_status: null, p_is_undo: true });
    expect(await sentBy(0)).toMatchObject({ p_progress_pct: 0, p_status: 'todo', p_is_undo: true });
  });

  it('names the board worked on last, or none', async () => {
    const row = {
      logged_at: CLOCK.now,
      goal_nodes: { board_id: BOARD, boards: { is_archived: false } },
    };
    const some = fake({ progress_logs: { data: [row], error: null } });
    expect(await some.api.lastWorkedOnBoard()).toEqual({ board_id: BOARD, logged_at: CLOCK.now });
    expect(await fake().api.lastWorkedOnBoard()).toBeNull();
  });

  it('completes a habit by checking today, and unchecks it again', async () => {
    const saved = goal(32, 'action', 12, 1, 1).goal;
    const { api, calls } = fake({ set_habit_check: { data: saved, error: null } });
    const pick = {
      kind: 'habit' as const,
      goal_id: saved.id,
      cell_id: uuid(532),
      progress_pct: 0,
      can_add_progress: false,
    };
    await api.completeGoal(pick, CLOCK);
    await api.uncheckHabit(pick, CLOCK);
    expect(calls.map((call) => [call.target, call.args[0]])).toEqual([
      [
        'set_habit_check',
        { p_goal_id: saved.id, p_date: '2027-03-15', p_checked: true, p_source: 'app' },
      ],
      [
        'set_habit_check',
        { p_goal_id: saved.id, p_date: '2027-03-15', p_checked: false, p_source: 'app' },
      ],
    ]);
    await expect(api.addProgress(pick)).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(api.uncheckHabit({ ...pick, kind: 'goal' }, CLOCK)).rejects.toMatchObject({
      code: 'invalid_input',
    });
    expect(calls).toHaveLength(2);
  });

  it('undoes a change by restoring the previous progress, flagged as an undo', async () => {
    const saved = goal(23, 'action', 11, 2, 50).cell;
    const { api, calls } = fake({ update_progress: { data: saved, error: null } });
    const { detail, logs } = sample();
    const [latest] = buildHomeModel(detail, logs, CLOCK).recent as [RecentChange];
    await api.undoChange(latest);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[0]).toEqual({
      p_cell_id: uuid(523),
      p_progress_pct: 50,
      p_status: null,
      p_note: null,
      p_source: 'app',
      p_is_undo: true,
    });
  });

  it('undoes back to 0% as "not started", and a habit check by unchecking its date', async () => {
    const saved = goal(31, 'action', 12, 0, 0);
    const { api, calls } = fake({
      update_progress: { data: saved.cell, error: null },
      set_habit_check: { data: saved.goal, error: null },
    });
    const change: RecentChange = {
      log_id: uuid(7001),
      goal_id: uuid(31),
      cell_id: uuid(531),
      kind: 'goal',
      habit_date: null,
      title: '이력서 고치기',
      previous_pct: 0,
      new_pct: 10,
      logged_at: at('2027-03-15'),
      text: '0% → 10%',
      undoable: true,
    };
    await api.undoChange(change);
    await api.undoChange({ ...change, kind: 'habit', habit_date: '2027-03-14' });
    expect(calls.map((call) => [call.target, call.args[0]])).toEqual([
      [
        'update_progress',
        {
          p_cell_id: uuid(531),
          p_progress_pct: 0,
          p_status: 'todo',
          p_note: null,
          p_source: 'app',
          p_is_undo: true,
        },
      ],
      [
        'set_habit_check',
        { p_goal_id: uuid(31), p_date: '2027-03-14', p_checked: false, p_source: 'app' },
      ],
    ]);
  });

  it('refuses to undo a change that is no longer the latest', async () => {
    const { api, calls } = fake();
    const { detail, logs } = sample();
    const older = buildHomeModel(detail, logs, CLOCK).recent[2]!;
    await expect(api.undoChange(older)).rejects.toMatchObject({ code: 'invalid_input' });
    expect(calls).toEqual([]);
  });
});
