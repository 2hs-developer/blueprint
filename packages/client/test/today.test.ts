import type {
  Board,
  Cell,
  GoalLevel,
  GoalNode,
  GoalStatus,
  ProgressLog,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  DONE_TODAY_TEXT,
  HOME_LOG_LIMIT,
  buildHomeModel,
  createBoardsApi,
  createTodayApi,
  describeChange,
  describeReason,
  deviceClock,
  recentChanges,
  type BoardDetail,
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
function log(goalNumber: number, previous_pct: number, new_pct: number, logged_at: string) {
  logSequence += 1;
  return {
    id: uuid(7000 + logSequence),
    cell_id: uuid(goalNumber + 500),
    goal_node_id: uuid(goalNumber),
    delta_note: null,
    previous_pct,
    new_pct,
    source: 'web',
    logged_at,
  } satisfies ProgressLog;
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

  it('does not offer undo when the goal has changed since, or has no cell', () => {
    const { detail, logs } = sample();
    // Progress was changed by something the log window does not show.
    const moved: BoardDetail = {
      ...detail,
      goals: detail.goals.map((row) => (row.id === uuid(31) ? { ...row, progress_pct: 45 } : row)),
      cells: detail.cells.filter((cell) => cell.goal_node_id !== uuid(23)),
    };
    const recent = recentChanges(moved, logs);
    expect(recent.map((change) => change.undoable)).toEqual([false, false, false, false]);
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
    const local = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
    expect(clock.today).toBe(local);
  });
});

describe('today api', () => {
  function fake(results: Record<string, unknown> = {}) {
    const calls: { target: string; method: string; args: unknown[] }[] = [];
    const builder = (table: string) => {
      const result = results[table] ?? { data: [], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'gte', 'order', 'limit']) {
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
    return { api: createTodayApi(client, createBoardsApi(client, 'app')), calls };
  }

  function served(extra: Record<string, unknown> = {}) {
    const { detail, logs } = sample();
    return fake({
      boards: { data: detail.board, error: null },
      goal_nodes: { data: detail.goals, error: null },
      cells: { data: detail.cells, error: null },
      // The join adds a column the schema does not know; it must not break parsing.
      progress_logs: {
        data: logs.map((entry) => ({ ...entry, goal_nodes: { board_id: BOARD } })),
        error: null,
      },
      ...extra,
    });
  }

  it('builds the home from server rows only', async () => {
    const { detail, logs } = sample();
    const { api } = served();
    expect(await api.getHome(BOARD, CLOCK)).toEqual(buildHomeModel(detail, logs, CLOCK));
  });

  it('reads the logs of one board inside the window, newest first', async () => {
    const { api, calls } = served();
    await api.getHome(BOARD, CLOCK);
    const logCalls = calls.filter((call) => call.target === 'progress_logs');
    expect(logCalls.map((call) => [call.method, ...call.args])).toEqual([
      ['select', '*, goal_nodes!inner(board_id)'],
      ['eq', 'goal_nodes.board_id', BOARD],
      ['gte', 'logged_at', '2026-12-15T03:00:00.000Z'],
      ['order', 'logged_at', { ascending: false }],
      ['limit', HOME_LOG_LIMIT],
    ]);
    expect(calls.some((call) => call.method === 'rpc')).toBe(false);
  });

  it('returns null for a board that does not exist', async () => {
    expect(
      await fake({ boards: { data: null, error: null } }).api.getHome(BOARD, CLOCK),
    ).toBeNull();
    const malformed = { data: null, error: { code: '22P02', message: 'invalid uuid' } };
    expect(
      await fake({ boards: malformed, progress_logs: malformed }).api.getHome('x', CLOCK),
    ).toBeNull();
  });

  it('maps a failing log query to an app error', async () => {
    const { api } = served({
      progress_logs: { data: null, error: { message: 'Failed to fetch' } },
    });
    await expect(api.getHome(BOARD, CLOCK)).rejects.toMatchObject({ code: 'offline' });
  });

  it('completes a goal and adds ten points through update_progress', async () => {
    const saved = goal(22, 'action', 11, 1, 70).cell;
    const { api, calls } = fake({ update_progress: { data: saved, error: null } });
    await api.completeGoal(saved.id);
    await api.addProgress(saved.id, 60);
    await api.addProgress(saved.id, 95);
    await api.addProgress(saved.id, 40, 25);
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
  });

  it('undoes a change by restoring the previous progress', async () => {
    const saved = goal(23, 'action', 11, 2, 50).cell;
    const { api, calls } = fake({ update_progress: { data: saved, error: null } });
    const { detail, logs } = sample();
    const [latest] = buildHomeModel(detail, logs, CLOCK).recent as [RecentChange];
    expect((await api.undoChange(latest)).progress_pct).toBe(50);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[0]).toMatchObject({
      p_cell_id: uuid(523),
      p_progress_pct: 50,
      p_status: null,
    });
  });

  it('refuses to undo a change that is no longer the latest', async () => {
    const { api, calls } = fake();
    const { detail, logs } = sample();
    const older = buildHomeModel(detail, logs, CLOCK).recent[2]!;
    await expect(api.undoChange(older)).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(api.undoChange({ ...older, undoable: true, cell_id: null })).rejects.toMatchObject(
      { code: 'invalid_input' },
    );
    expect(calls).toEqual([]);
  });
});
