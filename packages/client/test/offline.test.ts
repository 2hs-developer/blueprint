import type {
  Board,
  Cell,
  GoalNode,
  GoalRepeatRule,
  HabitCheck,
  ProgressLog,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  MAX_SERVER_FAILURES,
  clearOfflineData,
  createBoardsApi,
  createHabitsApi,
  createMemoryStorage,
  createOfflineApi,
  createTodayApi,
  describeLogoutLoss,
  describeNotice,
  describeOfflineStatus,
  readOfflineOwner,
  requireOnline,
  type OfflineApi,
  type OfflineApiOptions,
  type OfflineStorage,
  type TodayClock,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const USER = uuid(900);
const OTHER_USER = uuid(901);
const BOARD = uuid(1);
const RUN = 21;
const READ = 22;
const HABIT = 23;
const CREATED = '2027-01-01T00:00:00+00:00';
const CLOCK: TodayClock = {
  now: '2027-03-15T03:00:00.000Z',
  today: '2027-03-15',
  utcOffsetMinutes: 540,
};

/** One time line for the devices and the server; every look moves it a second. */
function createTime(start = '2027-03-15T03:00:00.000Z') {
  let ms = Date.parse(start);
  return {
    now: () => new Date((ms += 1000)),
    forward: (minutes: number) => void (ms += minutes * 60_000),
  };
}

/** `lose_reply`: applied, but no answer. `late`: arrives only with `deliverLate`. */
type Fault = 'offline' | 'lose_reply' | 'late' | { message: string };

/** The tables and write functions the module uses, with faults on demand. */
function createServer(time: ReturnType<typeof createTime>) {
  const goal = (n: number, level: GoalNode['level'], parent: number | null, title: string) =>
    ({
      id: uuid(n),
      user_id: USER,
      board_id: BOARD,
      parent_goal_id: parent === null ? null : uuid(parent),
      level,
      title,
      memo: null,
      status: 'todo',
      progress_pct: 0,
      target_date: null,
      period: null,
      color: null,
      position_index: n % 10,
      created_at: CREATED,
      updated_at: CREATED,
      updated_by: 'user',
    }) as GoalNode;
  const board: Board = {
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
  };
  const db = {
    boards: [board],
    board_views: [],
    goal_nodes: [
      goal(10, 'core', null, '한 해'),
      goal(11, 'sub', 10, '건강'),
      goal(RUN, 'action', 11, '달리기'),
      goal(READ, 'action', 11, '책 읽기'),
      goal(HABIT, 'action', 11, '스트레칭'),
    ],
    goal_repeat_rules: [
      {
        id: uuid(31),
        user_id: USER,
        board_id: BOARD,
        goal_node_id: uuid(HABIT),
        effective_from: '2027-01-01',
        kind: 'daily',
        weekdays: null,
        times_per_week: null,
        created_at: CREATED,
      } as GoalRepeatRule,
    ],
    habit_checks: [] as HabitCheck[],
    progress_logs: [] as ProgressLog[],
  };
  const cells = (): Cell[] =>
    db.goal_nodes.map((node) => ({
      id: node.id.replace('8000-0', '8000-5'),
      board_id: node.board_id,
      goal_node_id: node.id,
      level: node.level,
      parent_cell_id: node.parent_goal_id?.replace('8000-0', '8000-5') ?? null,
      position_index: node.position_index % 9,
      title: node.title,
      memo: null,
      color: null,
      status: node.status,
      progress_pct: node.progress_pct,
      target_date: null,
      updated_at: node.updated_at,
      updated_by: 'user',
    }));
  let sequence = 5000;
  const state = {
    offline: false,
    user: USER as string | null,
    /** Faults for the next writes, in order; null lets one through. */
    faults: [] as (Fault | null)[],
    /** Writes that were applied; repeats of a change id are not. */
    writes: [] as string[],
    late: [] as (() => unknown)[],
    /** The day after: no change was made today, only each goal's last one is given. */
    lastLogsOnly: false,
    beforeWrite: null as null | (() => void),
    beforeRead: null as null | (() => Promise<void>),
  };
  const networkError = { data: null, error: { message: 'TypeError: Failed to fetch' } };

  function log(node: GoalNode, values: Partial<ProgressLog>) {
    db.progress_logs.unshift({
      id: uuid((sequence += 1)),
      cell_id: null,
      goal_node_id: node.id,
      delta_note: null,
      previous_pct: node.progress_pct,
      new_pct: node.progress_pct,
      source: 'app',
      habit_date: null,
      habit_checked: null,
      is_undo: false,
      logged_at: time.now().toISOString(),
      ...values,
    });
  }

  const refuse = (message: string) => ({ data: null, error: { message } });

  type Args = Record<string, unknown>;
  type Answer = { data: unknown; error: unknown };

  /** Like the database (20261226000700): one change id is applied once. */
  const applied = new Map<string, { request: string; answer: Answer }>();
  function receive(fn: string, args: Args): Answer {
    const { p_change_id, p_expected_pct, ...request } = args;
    const text = JSON.stringify([fn, request]);
    const first = applied.get(p_change_id as string);
    if (first) return first.request === text ? first.answer : refuse('change_id_reused: x');
    const goal = db.goal_nodes.find(
      (item) => item.id.replace('8000-0', '8000-5') === args.p_cell_id,
    );
    if (p_expected_pct !== undefined && goal && goal.progress_pct !== p_expected_pct) {
      return refuse('progress_conflict: the goal is somewhere else');
    }
    const answer = structuredClone(write(fn, request));
    if (!answer.error) {
      state.writes.push(`${fn}:${args.p_progress_pct ?? args.p_checked}`);
      if (p_change_id) applied.set(p_change_id as string, { request: text, answer });
    }
    return answer;
  }

  function write(fn: string, args: Args): Answer {
    if (fn === 'update_progress') {
      const cell = cells().find((item) => item.id === args.p_cell_id);
      const node = db.goal_nodes.find((item) => item.id === cell?.goal_node_id);
      if (!node || node.user_id !== state.user) return refuse('cell_not_found: no such cell');
      if (db.goal_repeat_rules.some((rule) => rule.goal_node_id === node.id)) {
        return refuse('habit_progress_locked: this goal repeats');
      }
      const pct = args.p_progress_pct as number;
      if (pct !== node.progress_pct || args.p_note) {
        log(node, {
          previous_pct: node.progress_pct,
          new_pct: pct,
          source: args.p_source as ProgressLog['source'],
          delta_note: args.p_note as string | null,
          is_undo: args.p_is_undo === true,
        });
      }
      node.progress_pct = pct;
      node.status = args.p_status as GoalNode['status'];
      return { data: cells().find((item) => item.id === args.p_cell_id), error: null };
    }
    const node = db.goal_nodes.find((item) => item.id === args.p_goal_id);
    if (!node) return refuse('goal_not_found: no such goal');
    const same = (row: HabitCheck) =>
      row.goal_node_id === node.id && row.check_date === args.p_date;
    if (db.habit_checks.some(same) !== args.p_checked) {
      if (args.p_checked) {
        db.habit_checks.push({
          id: uuid((sequence += 1)),
          user_id: USER,
          board_id: BOARD,
          goal_node_id: node.id,
          check_date: args.p_date as string,
          source: 'app',
          created_at: time.now().toISOString(),
        });
      } else db.habit_checks = db.habit_checks.filter((row) => !same(row));
      log(node, {
        habit_date: args.p_date as string,
        habit_checked: args.p_checked as boolean,
        source: args.p_source as ProgressLog['source'],
      });
    }
    return { data: node, error: null };
  }

  const client = {
    auth: {
      getSession: async () => ({
        data: { session: state.user ? { user: { id: state.user } } : null },
        error: null,
      }),
    },
    from(table: string) {
      const filters: [string, unknown][] = [];
      let single = false;
      let since = false;
      const run = async () => {
        if (state.offline) return networkError;
        if (state.lastLogsOnly && table === 'progress_logs' && since)
          return { data: [], error: null };
        const source = table === 'cells' ? cells() : db[table as keyof typeof db];
        const rows = structuredClone(
          (source as unknown as Record<string, unknown>[]).filter(
            (row) =>
              (row.user_id === undefined || row.user_id === state.user) &&
              filters.every(([column, value]) => row[column] === value),
          ),
        );
        if (table === 'goal_nodes') await state.beforeRead?.();
        return { data: single ? (rows[0] ?? null) : rows, error: null };
      };
      const chain: Record<string, unknown> = {
        eq: (column: string, value: unknown) => {
          if (!column.includes('.')) filters.push([column, value]);
          return chain;
        },
        gte: () => {
          since = true;
          return chain;
        },
        maybeSingle: () => {
          single = true;
          return chain;
        },
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          run().then(resolve, reject),
      };
      for (const method of ['select', 'order', 'lte', 'limit', 'range'])
        chain[method] = () => chain;
      return chain;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'goal_last_progress_logs') {
        if (state.offline) return networkError;
        const last = db.progress_logs.filter(
          (log, index, all) =>
            all.findIndex((item) => item.goal_node_id === log.goal_node_id) === index,
        );
        return { data: state.lastLogsOnly ? structuredClone(last) : [], error: null };
      }
      const fault = state.offline ? 'offline' : state.faults.shift();
      if (fault === 'offline') return networkError;
      if (typeof fault === 'object' && fault !== null) return { data: null, error: fault };
      if (fault === 'late') {
        state.late.push(() => receive(fn, args));
        return networkError;
      }
      state.beforeWrite?.();
      const result = receive(fn, args);
      return fault === 'lose_reply' ? networkError : result;
    },
  } as unknown as SupabaseClient;

  return {
    client,
    db,
    state,
    deliverLate: () => state.late.splice(0).forEach((arrive) => arrive()),
    goal: (n: number) => db.goal_nodes.find((node) => node.id === uuid(n))!,
    /** The same person on another device. */
    elsewhere: (n: number, pct: number) =>
      write('update_progress', {
        p_cell_id: uuid(n).replace('8000-0', '8000-5'),
        p_progress_pct: pct,
        p_status: pct >= 100 ? 'done' : pct > 0 ? 'in_progress' : 'todo',
        p_note: null,
        p_source: 'web',
      }),
  };
}

type Server = ReturnType<typeof createServer>;

function device(
  server: Server,
  storage: OfflineStorage,
  time: ReturnType<typeof createTime>,
  extra: Partial<OfflineApiOptions> = {},
): OfflineApi {
  const boards = createBoardsApi(server.client, 'app');
  const habits = createHabitsApi(server.client, 'app');
  return createOfflineApi({
    client: server.client,
    boards,
    habits,
    today: createTodayApi(server.client, boards, habits),
    storage,
    source: 'app',
    now: time.now,
    ...extra,
  });
}

async function setup(extra: Partial<OfflineApiOptions> = {}) {
  const time = createTime();
  const server = createServer(time);
  const storage = extra.storage ?? createMemoryStorage();
  const api = device(server, storage, time, extra);
  await api.open(USER);
  await api.listBoards();
  await api.readPlan(BOARD, CLOCK);
  const goOffline = () => {
    server.state.offline = true;
    api.setOnline(false);
  };
  const goOnline = async () => {
    server.state.offline = false;
    api.setOnline(true);
    await api.sync();
  };
  return { time, server, storage, api, goOffline, goOnline };
}

const cellId = (n: number) => uuid(n).replace('8000-0', '8000-5');

async function shown(api: OfflineApi, n: number): Promise<GoalNode> {
  const plan = await api.readPlan(BOARD, CLOCK);
  return plan!.data.detail.goals.find((goal) => goal.id === uuid(n))!;
}

/** Sets a goal's progress from what the screen shows now. */
async function set(api: OfflineApi, n: number, pct: number, note?: string) {
  return api.setProgress(await shown(api, n), cellId(n), { progress_pct: pct, note });
}

describe('offline reading', () => {
  it('shows the saved home and board, and says from when', async () => {
    const { api, goOffline } = await setup();
    const fresh = await api.readPlan(BOARD, CLOCK);
    expect(fresh!.saved_at).toBeNull();
    goOffline();
    const saved = await api.readPlan(BOARD, CLOCK);
    expect(saved!.data).toEqual(fresh!.data);
    expect(saved!.saved_at).not.toBeNull();
    expect((await api.listBoards()).data).toHaveLength(1);
    expect(describeOfflineStatus(api.getStatus(), CLOCK)).toBe('오프라인 · 마지막 동기화 12:00');
  });

  it('computes the home for the day it is read, not the day it was saved', async () => {
    const { api, goOffline } = await setup();
    await api.setHabitCheck(BOARD, { goal_id: uuid(HABIT), title: '스트레칭' }, CLOCK.today, true);
    goOffline();
    const pick = async (clock: TodayClock) =>
      (await api.readPlan(BOARD, clock))!.data.home.picks.find((p) => p.goal_id === uuid(HABIT));
    expect((await pick(CLOCK))?.done).toBe(true);
    expect(
      (await pick({ ...CLOCK, now: '2027-03-16T03:00:00.000Z', today: '2027-03-16' }))?.done,
    ).toBe(false);
  });

  it('falls back when the device claims a connection but nothing answers', async () => {
    const { api, server } = await setup();
    server.state.offline = true;
    expect((await api.readPlan(BOARD, CLOCK))!.saved_at).not.toBeNull();
    expect(api.getStatus().online).toBe(false);
  });

  it('falls back when the server does not answer in time', async () => {
    const { api, server } = await setup({ readTimeoutMs: 20 });
    server.state.beforeRead = () => new Promise(() => undefined);
    expect((await api.readPlan(BOARD, CLOCK))!.saved_at).not.toBeNull();
  });

  it('says so when nothing was saved, and never invents a plan', async () => {
    const { server, time } = await setup();
    server.state.offline = true;
    const empty = device(server, createMemoryStorage(), time);
    await empty.open(USER);
    await expect(empty.readPlan(BOARD, CLOCK)).rejects.toMatchObject({ code: 'offline' });
    await expect(empty.listBoards()).rejects.toMatchObject({ code: 'offline' });
  });

  it('forgets a board that was deleted elsewhere', async () => {
    const { api, server, storage } = await setup();
    server.db.boards = [];
    await api.listBoards();
    expect((await storage.getAllKeys()).some((key) => key.includes('plan.'))).toBe(false);
  });

  it('drops damaged, old-version and foreign copies instead of showing them', async () => {
    const { api, storage, goOffline } = await setup();
    goOffline();
    const key = (await storage.getAllKeys()).find((item) => item.includes('plan.'))!;
    const good = (await storage.getItem(key))!;
    const parsed = JSON.parse(good);
    const orphan = structuredClone(parsed);
    orphan.data.detail.goals.shift();
    for (const bad of [
      good.slice(0, 500),
      JSON.stringify({ ...parsed, version: 0 }),
      JSON.stringify({ ...parsed, user_id: OTHER_USER }),
      JSON.stringify(parsed).replaceAll('"progress_pct":0', '"progress_pct":999'),
      JSON.stringify(orphan),
    ]) {
      await storage.setItem(key, bad);
      await expect(api.readPlan(BOARD, CLOCK)).rejects.toMatchObject({ code: 'offline' });
      expect(await storage.getItem(key)).toBeNull();
    }
    await storage.setItem(key, good);
    expect(await api.readPlan(BOARD, CLOCK)).not.toBeNull();
  });
});

describe('whose data it is', () => {
  it('removes the plans and changes of the previous user', async () => {
    const { api, server, storage, time, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    const next = device(server, storage, time);
    next.setOnline(false);
    await next.open(OTHER_USER);
    expect(next.getStatus().waiting).toBe(0);
    expect((await storage.getAllKeys()).some((key) => key.includes(USER))).toBe(false);
    await expect(next.readPlan(BOARD, CLOCK)).rejects.toMatchObject({ code: 'offline' });
    expect(await readOfflineOwner(storage)).toBe(OTHER_USER);
  });

  it('does not send or drop changes under another login', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    server.state.user = OTHER_USER;
    await goOnline();
    expect(server.state.writes).toEqual([]);
    expect(api.getStatus()).toMatchObject({ waiting: 1, sync: 'failed', notices: [] });
  });

  it('logout leaves nothing behind, even when a read was under way', async () => {
    const { api, server, storage, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    expect(describeLogoutLoss(api.getStatus().waiting)).toContain('1개');
    server.state.faults = [{ message: 'boom' }];
    await goOnline();
    let release = () => {};
    server.state.beforeRead = () => new Promise((resolve) => (release = resolve));
    const reading = api.readPlan(BOARD, CLOCK).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await api.wipe();
    release();
    expect(await reading).toMatchObject({ code: 'session_expired' });
    expect(await storage.getAllKeys()).toEqual([]);
    await expect(api.listBoards()).rejects.toMatchObject({ code: 'session_expired' });
  });

  it('keeps waiting changes when the login only expired', async () => {
    const { api, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    api.close();
    await api.open(USER);
    expect(api.getStatus().waiting).toBe(1);
  });

  it('stores no login data and touches only its own keys', async () => {
    const storage = createMemoryStorage({ 'sb-auth-token': 'keep' });
    await setup({ storage });
    for (const key of await storage.getAllKeys()) {
      if (key === 'sb-auth-token') continue;
      expect(await storage.getItem(key)).not.toMatch(/token|password|email/i);
    }
    await clearOfflineData(storage);
    expect(await storage.getAllKeys()).toEqual(['sb-auth-token']);
  });
});

describe('changes without a connection', () => {
  it('shows them at once, with the totals above them, and sends them in order', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    expect(await set(api, RUN, 80)).toBe('waiting');
    expect(await set(api, READ, 100)).toBe('waiting');
    expect(await set(api, RUN, 90)).toBe('waiting');
    const habit = { goal_id: uuid(HABIT), title: '스트레칭' };
    await api.setHabitCheck(BOARD, habit, '2027-03-15', true);
    expect((await shown(api, RUN)).progress_pct).toBe(90);
    expect((await shown(api, 11)).progress_pct).toBe(24);
    expect((await api.listBoards()).data[0]!.achievement_pct).toBe(3);
    expect(describeOfflineStatus(api.getStatus(), CLOCK)).toContain('동기화 대기 4개');
    expect(server.state.writes).toEqual([]);

    await goOnline();
    expect(server.state.writes).toEqual([
      'update_progress:80',
      'update_progress:100',
      'update_progress:90',
      'set_habit_check:true',
    ]);
    expect(api.getStatus()).toMatchObject({ waiting: 0, sync: 'done', notices: [] });
    expect(server.goal(RUN).progress_pct).toBe(90);
  });

  it('completes picks and adds up quick taps', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    const { picks } = (await api.readPlan(BOARD, CLOCK))!.data.home;
    const run = picks.find((pick) => pick.goal_id === uuid(RUN))!;
    const read = picks.find((pick) => pick.goal_id === uuid(READ))!;
    // Both taps come from the same, not yet refreshed row.
    await api.addProgress(BOARD, run);
    await api.addProgress(BOARD, run);
    await api.completeGoal(BOARD, read, CLOCK);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(20);
    expect(server.goal(READ)).toMatchObject({ progress_pct: 100, status: 'done' });
  });

  it('also goes through the queue online, and reports the result', async () => {
    const { api, server } = await setup();
    expect(await set(api, RUN, 30)).toBe('saved');
    expect(server.goal(RUN).progress_pct).toBe(30);
    const { recent } = (await api.readPlan(BOARD, CLOCK))!.data.home;
    expect(await api.undoChange(BOARD, recent[0]!)).toBe('saved');
    expect(server.goal(RUN)).toMatchObject({ progress_pct: 0, status: 'todo' });
    expect(server.db.progress_logs[0]!.is_undo).toBe(true);
  });

  it('undoing a change that was never sent sends nothing', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 30);
    const { recent } = (await api.readPlan(BOARD, CLOCK))!.data.home;
    await api.undoChange(BOARD, recent[0]!);
    const habit = { goal_id: uuid(HABIT), title: '스트레칭' };
    await api.setHabitCheck(BOARD, habit, '2027-03-15', true);
    await api.setHabitCheck(BOARD, habit, '2027-03-15', false);
    expect(api.getStatus().waiting).toBe(0);
    expect((await shown(api, RUN)).progress_pct).toBe(0);
    await goOnline();
    expect(server.state.writes).toEqual([]);
  });

  it('keeps structural edits and new plans online-only', async () => {
    const { api, goOffline } = await setup();
    expect(() => requireOnline(api.getStatus(), 'create_plan')).not.toThrow();
    goOffline();
    expect(() => requireOnline(api.getStatus(), 'create_plan')).toThrow(/만들 수 있어요/);
  });
});

describe('replay', () => {
  it('goes on after the app was closed halfway, without repeating anything', async () => {
    const { api, server, storage, time, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    await set(api, READ, 50);
    await set(api, RUN, 60);
    // The first is saved; the second reaches the server and the app dies.
    server.state.offline = false;
    server.state.faults = [null, 'lose_reply'];
    api.setOnline(true);
    await api.sync();
    expect(server.state.writes).toEqual(['update_progress:40', 'update_progress:50']);

    const reopened = device(server, storage, time);
    await reopened.open(USER);
    expect(reopened.getStatus().waiting).toBe(2);
    await reopened.sync();
    expect(server.state.writes).toEqual([
      'update_progress:40',
      'update_progress:50',
      'update_progress:60',
    ]);
    expect(reopened.getStatus()).toMatchObject({ waiting: 0, notices: [] });
  });

  it('recognises a saved change after a lost reply, even if it was changed again since', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40, '비 오는 날에도');
    server.state.faults = ['lose_reply'];
    await goOnline();
    expect(api.getStatus()).toMatchObject({ waiting: 1, sync: 'failed', online: false });
    server.elsewhere(RUN, 70);
    await api.sync();
    expect(server.state.writes).toEqual(['update_progress:40']);
    expect(server.goal(RUN).progress_pct).toBe(70);
    expect(server.db.progress_logs.filter((log) => log.delta_note)).toHaveLength(1);
    expect(api.getStatus()).toMatchObject({ waiting: 0, notices: [], online: true });
  });

  it('sends the same change again after a crash between storing and sending', async () => {
    const { api, server, storage, time, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40, '메모');
    // The attempt is stored; the request never leaves.
    server.state.faults = ['offline'];
    server.state.offline = false;
    api.setOnline(true);
    await api.sync();
    expect(server.state.writes).toEqual([]);
    const reopened = device(server, storage, time);
    await reopened.open(USER);
    await reopened.sync();
    expect(server.state.writes).toEqual(['update_progress:40']);
    expect(server.db.progress_logs).toHaveLength(1);
    expect(reopened.getStatus()).toMatchObject({ waiting: 0, notices: [] });
  });

  it('a request that arrives after its retry and a later change does nothing', async () => {
    const { api, server } = await setup();
    server.state.faults = ['late'];
    expect(await set(api, RUN, 40)).toBe('waiting');
    await api.sync();
    expect(await set(api, RUN, 60)).toBe('saved');
    server.deliverLate();
    expect(server.goal(RUN).progress_pct).toBe(60);
    expect(server.state.writes).toEqual(['update_progress:40', 'update_progress:60']);
  });

  it('decides again when the goal changes between looking and writing', async () => {
    const { api, server } = await setup();
    let changes = 1;
    server.state.beforeWrite = () => {
      if (changes-- > 0) server.elsewhere(RUN, 80);
    };
    // The other change is the later one, so it stays.
    expect(await set(api, RUN, 40)).toBe('kept_other');
    expect(server.goal(RUN).progress_pct).toBe(80);
    expect(server.state.writes).toEqual([]);
  });

  it('decides again when a change that never arrived is overtaken', async () => {
    const { api, server } = await setup();
    server.state.faults = ['offline'];
    expect(await set(api, RUN, 40)).toBe('waiting');
    server.elsewhere(RUN, 70);
    await api.sync();
    expect(server.goal(RUN).progress_pct).toBe(70);
    expect(api.getStatus().notices).toMatchObject([{ kind: 'kept_other', other_pct: 70 }]);
  });

  it('stays the same change when it is sent again after unexplained errors', async () => {
    const { api, server } = await setup();
    // Applied, but every answer is lost in front of the server.
    server.state.faults = ['lose_reply'];
    await set(api, RUN, 40, '메모');
    server.state.faults = Array.from({ length: MAX_SERVER_FAILURES }, () => ({ message: '502' }));
    for (let i = 0; i < MAX_SERVER_FAILURES; i += 1) await api.sync();
    const [notice] = api.getStatus().notices;
    expect(notice).toMatchObject({ kind: 'refused', reason: 'server_error' });
    await api.resolveNotice(notice!.id, 'switch');
    expect(server.db.progress_logs).toHaveLength(1);
    expect(api.getStatus()).toMatchObject({ waiting: 0, notices: [] });
  });

  it('adds one step to what the screen shows after another device reset the goal', async () => {
    const { api, server } = await setup();
    const pick = async () =>
      (await api.readPlan(BOARD, CLOCK))!.data.home.picks.find((p) => p.goal_id === uuid(RUN))!;
    const first = await pick();
    await api.addProgress(BOARD, first);
    expect(server.goal(RUN).progress_pct).toBe(10);
    server.elsewhere(RUN, 0);
    const again = await pick();
    expect(again.progress_pct).toBe(0);
    await api.addProgress(BOARD, again);
    expect(server.goal(RUN).progress_pct).toBe(10);
    // A second tap on the row that was not read again still adds up.
    await api.addProgress(BOARD, again);
    expect(server.goal(RUN).progress_pct).toBe(20);
  });

  it('does not re-check a habit that was unchecked after a lost reply', async () => {
    const { api, server } = await setup();
    server.state.faults = ['lose_reply'];
    const habit = { goal_id: uuid(HABIT), title: '스트레칭' };
    expect(await api.setHabitCheck(BOARD, habit, '2027-03-15', true)).toBe('waiting');
    await createHabitsApi(server.client, 'web').uncheck(uuid(HABIT), '2027-03-15');
    await api.sync();
    expect(server.db.habit_checks).toEqual([]);
    expect(api.getStatus().waiting).toBe(0);
  });

  it('keeps a newer value from another device, says so, and can switch', async () => {
    const { api, server, time, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    time.forward(10);
    server.elsewhere(RUN, 80);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(80);
    const [notice] = api.getStatus().notices;
    expect(notice).toMatchObject({ kind: 'kept_other', other_pct: 80 });
    expect(describeNotice(notice!)).toMatchObject({ switch_label: '40%로 바꾸기' });
    await api.resolveNotice(notice!.id, 'switch');
    expect(server.goal(RUN).progress_pct).toBe(40);
    expect(api.getStatus().notices).toEqual([]);
  });

  it('replaces an older value from another device, says so, and can switch back', async () => {
    const { api, server, time, goOffline, goOnline } = await setup();
    goOffline();
    server.elsewhere(RUN, 80);
    time.forward(10);
    await set(api, RUN, 40);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(40);
    const [notice] = api.getStatus().notices;
    expect(notice).toMatchObject({ kind: 'replaced_other', other_pct: 80 });
    await api.resolveNotice(notice!.id, 'switch');
    expect(server.goal(RUN).progress_pct).toBe(80);
  });

  it('takes a completion back to what it was before, sent or not', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    const pick = {
      kind: 'goal' as const,
      goal_id: uuid(RUN),
      cell_id: cellId(RUN),
      title: '달리기',
    };
    await set(api, RUN, 30);
    goOffline();
    await api.completeGoal(BOARD, { ...pick, progress_pct: 30 }, CLOCK);
    expect((await shown(api, RUN)).progress_pct).toBe(100);
    await api.uncompleteGoal(BOARD, pick, CLOCK);
    // Neither was sent, so there is nothing to send.
    expect(api.getStatus().waiting).toBe(0);
    expect((await shown(api, RUN)).progress_pct).toBe(30);

    await goOnline();
    await api.completeGoal(BOARD, { ...pick, progress_pct: 30 }, CLOCK);
    goOffline();
    await api.uncompleteGoal(BOARD, pick, CLOCK);
    expect((await shown(api, RUN)).progress_pct).toBe(30);
    await goOnline();
    expect(server.goal(RUN)).toMatchObject({ progress_pct: 30, status: 'in_progress' });
    expect(server.state.writes.at(-1)).toBe('update_progress:30');
    expect(server.db.progress_logs[0]).toMatchObject({ is_undo: true });
  });

  it('takes a habit check back for the day it was made', async () => {
    const { api, server } = await setup();
    const pick = { kind: 'habit' as const, goal_id: uuid(HABIT), cell_id: null, title: '스트레칭' };
    await api.setHabitCheck(BOARD, pick, '2027-03-14', true);
    await api.uncompleteGoal(BOARD, pick, { today: '2027-03-14' });
    expect(server.db.habit_checks).toEqual([]);
  });

  it('takes a progress value back as an undo', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    const before = await shown(api, RUN);
    await set(api, RUN, 40);
    goOffline();
    await api.setProgress(
      { ...before, progress_pct: 40 },
      cellId(RUN),
      { progress_pct: 0, status: 'todo' },
      { undo: true },
    );
    await goOnline();
    expect(server.goal(RUN)).toMatchObject({ progress_pct: 0, status: 'todo' });
    expect(server.db.progress_logs[0]).toMatchObject({ is_undo: true });
  });

  it('keeps the saved plans when the login is gone', async () => {
    const { api, server, goOffline } = await setup();
    server.state.user = null;
    await expect(api.listBoards()).rejects.toMatchObject({ code: 'session_expired' });
    await expect(api.readPlan(BOARD, CLOCK)).rejects.toMatchObject({ code: 'session_expired' });
    goOffline();
    expect((await api.listBoards()).data).toHaveLength(1);
    expect(await api.readPlan(BOARD, CLOCK)).not.toBeNull();
  });

  it('reads only the saved plan when asked to, without a request', async () => {
    const { api, server } = await setup();
    const saved = (await api.readPlan(BOARD, CLOCK))!;
    server.elsewhere(RUN, 80);
    const read = (await api.readPlan(BOARD, CLOCK, undefined, { saved_only: true }))!;
    expect(read.saved_at).not.toBeNull();
    expect(read.data).toEqual(saved.data);
  });

  it('gives the counts of all checks when asked, changes that wait included', async () => {
    const { api, goOffline } = await setup();
    const goal = uuid(HABIT);
    expect((await api.readPlan(BOARD, CLOCK))!.data).not.toHaveProperty('check_counts');
    await api.setHabitCheck(BOARD, { goal_id: goal, title: '스트레칭' }, CLOCK.today, true);
    const read = async () => (await api.readPlan(BOARD, CLOCK, undefined, { counts: true }))!.data;
    expect((await read()).check_counts).toEqual(new Map([[goal, 1]]));
    goOffline();
    await api.setHabitCheck(BOARD, { goal_id: goal, title: '스트레칭' }, CLOCK.today, false);
    expect((await read()).check_counts?.get(goal)).toBe(0);
  });

  it('never undoes over a value set elsewhere', async () => {
    const { api, server, time, goOffline, goOnline } = await setup();
    await set(api, RUN, 30);
    goOffline();
    server.elsewhere(RUN, 80);
    time.forward(10);
    const { recent } = (await api.readPlan(BOARD, CLOCK))!.data.home;
    await api.undoChange(BOARD, recent[0]!);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(80);
    expect(api.getStatus().notices[0]).toMatchObject({ kind: 'kept_other' });
  });

  it('reports refused changes and still sends the rest', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    await set(api, READ, 50);
    await api.setHabitCheck(BOARD, { goal_id: uuid(HABIT), title: '스트레칭' }, CLOCK.today, true);
    server.db.goal_nodes = server.db.goal_nodes.filter((goal) => goal.id !== uuid(RUN));
    server.db.goal_repeat_rules.push({
      ...server.db.goal_repeat_rules[0]!,
      id: uuid(32),
      goal_node_id: uuid(READ),
    });
    await goOnline();
    expect(server.db.habit_checks).toHaveLength(1);
    expect(api.getStatus()).toMatchObject({
      waiting: 0,
      notices: [
        { kind: 'refused', reason: 'goal_gone' },
        { kind: 'refused', reason: 'goal_changed' },
      ],
    });
    await api.resolveNotice(api.getStatus().notices[0]!.id, 'dismiss');
    expect(api.getStatus().notices).toHaveLength(1);
  });

  it('retries server errors, then sets the change aside so the rest can go', async () => {
    const { api, server, goOffline, goOnline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    await set(api, READ, 50);
    server.state.faults = Array.from({ length: MAX_SERVER_FAILURES }, () => ({ message: 'boom' }));
    await goOnline();
    for (let i = 1; i < MAX_SERVER_FAILURES; i += 1) await api.sync();
    expect(server.goal(READ).progress_pct).toBe(50);
    const [notice] = api.getStatus().notices;
    expect(notice).toMatchObject({ kind: 'refused', reason: 'server_error' });
    await api.resolveNotice(notice!.id, 'switch');
    expect(server.goal(RUN).progress_pct).toBe(40);
  });

  it('waits when the server asks to slow down', async () => {
    const { api, server } = await setup();
    server.state.faults = [{ message: 'too_many_progress_updates: limit 600' }];
    expect(await set(api, RUN, 40)).toBe('waiting');
    expect(api.getStatus()).toMatchObject({ sync: 'failed', waiting: 1, notices: [] });
    await api.sync();
    expect(server.goal(RUN).progress_pct).toBe(40);
  });

  it('two modules over one storage send each change once', async () => {
    const { api, server, storage, time, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    await set(api, READ, 50);
    server.state.offline = false;
    const second = device(server, storage, time);
    api.setOnline(true);
    await Promise.all([second.open(USER), api.sync()]);
    await second.sync();
    expect(server.state.writes).toEqual(['update_progress:40', 'update_progress:50']);
  });

  it('does not bring an old value back from a read that began before a save', async () => {
    const { api, server } = await setup();
    let release = () => {};
    let reads = 0;
    server.state.beforeRead = () => {
      reads += 1;
      return reads === 1 ? new Promise((resolve) => (release = resolve)) : Promise.resolve();
    };
    const reading = api.readPlan(BOARD, CLOCK);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const goal = structuredClone(server.goal(RUN));
    expect(await api.setProgress(goal, cellId(RUN), { progress_pct: 40 })).toBe('saved');
    release();
    const plan = await reading;
    expect(plan!.data.detail.goals.find((g) => g.id === uuid(RUN))!.progress_pct).toBe(40);
  });
});

describe('own changes before the screen has read them', () => {
  /** Three quick slider changes, all from the 0% the screen still shows. */
  async function quickChanges(options: { slowBySeconds?: number; broken?: boolean } = {}) {
    const time = createTime();
    const server = createServer(time);
    const storage = createMemoryStorage();
    if (options.broken) storage.setItem = () => Promise.reject(new Error('full'));
    const slow = (options.slowBySeconds ?? 0) * 1000;
    const api = device(server, storage, time, {
      now: () => new Date(time.now().getTime() - slow),
    });
    await api.open(USER);
    const before = await shown(api, RUN);
    const results = [];
    for (const progress_pct of [10, 20, 30]) {
      results.push(await api.setProgress(before, cellId(RUN), { progress_pct }));
    }
    return { api, server, before, results };
  }

  for (const slowBySeconds of [0, 90]) {
    it(`are no conflict, with a clock ${slowBySeconds} seconds slow`, async () => {
      const { api, server, results } = await quickChanges({ slowBySeconds });
      expect(results).toEqual(['saved', 'saved', 'saved']);
      expect(server.goal(RUN).progress_pct).toBe(30);
      expect(api.getStatus().notices).toEqual([]);
    });
  }

  it('are no conflict on a device that cannot store them', async () => {
    const { api, server } = await quickChanges({ slowBySeconds: 90, broken: true });
    expect(server.goal(RUN).progress_pct).toBe(30);
    expect(api.getStatus().notices).toEqual([]);
  });

  it('are no conflict when the first is saved while the second is being made', async () => {
    const { api, server } = await setup();
    const before = await shown(api, RUN);
    let second: Promise<unknown> | undefined;
    server.state.beforeWrite = () => {
      second ??= api.setProgress(before, cellId(RUN), { progress_pct: 20 });
    };
    await api.setProgress(before, cellId(RUN), { progress_pct: 10 });
    await second;
    expect(server.goal(RUN).progress_pct).toBe(20);
    expect(api.getStatus().notices).toEqual([]);
  });

  it('still tell about a value that was set elsewhere in between', async () => {
    const { api, server, before } = await quickChanges();
    server.elsewhere(RUN, 70);
    await api.setProgress(before, cellId(RUN), { progress_pct: 40 });
    expect(api.getStatus().notices).toMatchObject([{ kind: 'replaced_other', other_pct: 70 }]);
  });
});

describe('taking a completion back the day after', () => {
  const pick = {
    kind: 'goal' as const,
    goal_id: uuid(RUN),
    cell_id: cellId(RUN),
    title: '달리기',
  };
  const NEXT_DAY = { ...CLOCK, now: '2027-03-16T03:00:00.000Z', today: '2027-03-16' };

  /** 60 → 100 → 80 → undo yesterday: the saved history has the undo only. */
  async function undoneYesterday() {
    const all = await setup();
    const { api, server } = all;
    await set(api, RUN, 60);
    await set(api, RUN, 100);
    await set(api, RUN, 80);
    await api.setProgress(
      await shown(api, RUN),
      cellId(RUN),
      { progress_pct: 100 },
      { undo: true },
    );
    server.state.lastLogsOnly = true;
    await api.readPlan(BOARD, NEXT_DAY);
    return all;
  }

  it('reads the whole history with a connection', async () => {
    const { api, server } = await undoneYesterday();
    expect(await api.uncompleteGoal(BOARD, pick, NEXT_DAY)).toBe('saved');
    expect(server.goal(RUN).progress_pct).toBe(60);
  });

  it('does not guess without one', async () => {
    const { api, server, goOffline, goOnline } = await undoneYesterday();
    goOffline();
    await expect(api.uncompleteGoal(BOARD, pick, NEXT_DAY)).rejects.toMatchObject({
      code: 'offline',
    });
    expect(api.getStatus().waiting).toBe(0);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(100);
  });

  it('asks the server when a connection came back unnoticed', async () => {
    const { api, server } = await undoneYesterday();
    server.state.offline = true;
    await api.readPlan(BOARD, NEXT_DAY);
    server.state.offline = false;
    await api.uncompleteGoal(BOARD, pick, NEXT_DAY);
    expect(server.goal(RUN).progress_pct).toBe(60);
  });
});

it('counts what another tab left waiting, before signing out', async () => {
  const { api, server, storage, time, goOffline, goOnline } = await setup();
  const other = device(server, storage, time);
  await other.open(USER);
  other.setOnline(false);
  goOffline();
  await other.setHabitCheck(BOARD, { goal_id: uuid(HABIT), title: '스트레칭' }, CLOCK.today, true);
  expect(api.getStatus().waiting).toBe(0);
  expect(await api.recount()).toBe(1);
  expect(describeLogoutLoss(api.getStatus().waiting)).not.toBeNull();

  // And forgets them again when the other tab has sent them.
  server.state.offline = false;
  other.setOnline(true);
  await other.sync();
  await goOnline();
  expect(api.getStatus().waiting).toBe(0);
});

describe('device storage', () => {
  /** Rejects writes that would go over `limit` characters in total. */
  function limited(limit: { chars: number }): OfflineStorage {
    const inner = createMemoryStorage();
    return {
      ...inner,
      async setItem(key, value) {
        let total = value.length;
        for (const other of await inner.getAllKeys()) {
          if (other !== key) total += (await inner.getItem(other))!.length;
        }
        if (total > limit.chars) throw new Error('QuotaExceededError');
        await inner.setItem(key, value);
      },
    };
  }

  it('gives up saved plans before it gives up a change', async () => {
    const limit = { chars: 1_000_000 };
    const storage = limited(limit);
    const { api, server, goOffline, goOnline } = await setup({ storage });
    goOffline();
    limit.chars = 2_000;
    const goal = structuredClone(server.goal(RUN));
    expect(await api.setProgress(goal, cellId(RUN), { progress_pct: 40 })).toBe('waiting');
    expect((await storage.getAllKeys()).some((key) => key.includes('plan.'))).toBe(false);
    await goOnline();
    expect(server.goal(RUN).progress_pct).toBe(40);
  });

  it('on a full device: works online, and refuses offline instead of pretending', async () => {
    const { api, server, goOffline } = await setup({ storage: limited({ chars: 0 }) });
    expect((await api.readPlan(BOARD, CLOCK))!.saved_at).toBeNull();
    expect(await set(api, RUN, 40)).toBe('saved');
    expect(server.goal(RUN).progress_pct).toBe(40);
    goOffline();
    const goal = structuredClone(server.goal(RUN));
    await expect(api.setProgress(goal, cellId(RUN), { progress_pct: 50 })).rejects.toThrow(
      /저장 공간/,
    );
  });

  it('stays within its size limit', async () => {
    const { api, storage, goOffline } = await setup({ maxChars: 1_000 });
    expect((await storage.getAllKeys()).some((key) => key.includes('plan.'))).toBe(false);
    goOffline();
    await expect(api.readPlan(BOARD, CLOCK)).rejects.toMatchObject({ code: 'offline' });
  });

  it('tells the person when waiting changes cannot be read, and keeps the good ones', async () => {
    const { api, server, storage, time, goOffline } = await setup();
    goOffline();
    await set(api, RUN, 40);
    await set(api, READ, 50);
    const key = (await storage.getAllKeys()).find((item) => item.endsWith('.queue'))!;
    const stored = JSON.parse((await storage.getItem(key))!);
    stored.data.changes[0].target_pct = 'x';
    await storage.setItem(key, JSON.stringify(stored));
    server.state.offline = false;
    const reopened = device(server, storage, time);
    await reopened.open(USER);
    await reopened.sync();
    expect(server.state.writes).toEqual(['update_progress:50']);
    expect(reopened.getStatus().notices).toMatchObject([{ kind: 'damaged' }]);
  });
});
