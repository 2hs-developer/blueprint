import {
  DEFAULT_REMINDER_SETTINGS,
  WidgetSnapshotSchema,
  type Board,
  type Cell,
  type GoalLevel,
  type GoalNode,
  type ProgressLog,
  type Reminder,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  createBoardsApi,
  createHabitsApi,
  createQuickActions,
  createRemindersApi,
  createTodayApi,
  createWidgetsApi,
  emptyWidgetSnapshot,
  type TodayClock,
} from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const USER = uuid(900);
const BOARD = uuid(1);
const CREATED = '2027-01-01T00:00:00+00:00';
const CLOCK: TodayClock = {
  now: '2027-03-15T10:00:00.000Z',
  today: '2027-03-15',
  utcOffsetMinutes: 540,
};

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
interface Call {
  target: string;
  args: unknown;
}

/** In-memory tables with the filters the code uses. RLS itself is tested in supabase/tests. */
function fakeClient(tables: Tables, options: { signedIn?: boolean; insertError?: Row } = {}) {
  const calls: Call[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let error: Row | null = null;
    const settle = (data: unknown) => ({ data: error ? null : data, error });
    const filter = (keep: (row: Row) => boolean) => {
      rows = rows.filter(keep);
      return chain;
    };
    const writes: { values?: Row } = {};
    const apply = () => {
      if (writes.values) for (const row of rows) Object.assign(row, writes.values);
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (key: string, value: unknown) => filter((row) => key.includes('.') || row[key] === value),
      in: (key: string, values: unknown[]) => filter((row) => values.includes(row[key])),
      gte: (key: string, value: string) =>
        filter((row) => Date.parse(String(row[key])) >= Date.parse(value)),
      lte: (key: string, value: string) =>
        filter((row) => Date.parse(String(row[key])) <= Date.parse(value)),
      order: (key: string, order?: { ascending?: boolean }) => {
        const sign = order?.ascending === false ? -1 : 1;
        rows.sort((a, b) => sign * String(a[key]).localeCompare(String(b[key])));
        return chain;
      },
      limit: (count: number) => {
        rows = rows.slice(0, count);
        return chain;
      },
      update: (values: Row) => {
        calls.push({ target: `${table}.update`, args: values });
        writes.values = values;
        return chain;
      },
      insert: (values: Row) => {
        calls.push({ target: `${table}.insert`, args: values });
        error = options.insertError ?? null;
        rows = [{ ...DEFAULT_REMINDER_SETTINGS, ...values }];
        return chain;
      },
      maybeSingle: async () => {
        apply();
        return settle(rows[0] ?? null);
      },
      single: async () => settle(rows[0]),
      then: (resolve: (value: unknown) => unknown) => {
        apply();
        return resolve(settle(rows));
      },
    };
    return chain;
  };
  const client = {
    from,
    rpc: async (fn: string, args: Row) => {
      calls.push({ target: fn, args });
      if (fn === 'goal_last_progress_logs') return { data: tables.last_logs ?? [], error: null };
      return { data: null, error: null };
    },
    auth: {
      getSession: async () => ({
        data: { session: options.signedIn === false ? null : { user: { id: USER } } },
      }),
    },
  } as unknown as SupabaseClient;
  const boards = createBoardsApi(client, 'app');
  const habits = createHabitsApi(client, 'app');
  const sources = { boards, habits, today: createTodayApi(client, boards, habits) };
  const actions = createQuickActions(client, 'widget');
  const reminders = createRemindersApi(client, sources, actions);
  const widgets = createWidgetsApi(sources, reminders, actions);
  const writes = () => calls.filter((call) => call.target !== 'goal_last_progress_logs');
  return { actions, reminders, widgets, writes };
}

function pair(
  n: number,
  level: GoalLevel,
  parent: number | null,
  position: number,
  extra: Partial<GoalNode> = {},
): { goal: GoalNode; cell: Cell } {
  const progress_pct = extra.progress_pct ?? 0;
  const goal: GoalNode = {
    id: uuid(n),
    user_id: USER,
    board_id: BOARD,
    parent_goal_id: parent === null ? null : uuid(parent),
    level,
    title: `목표 ${n}`,
    memo: null,
    status: progress_pct >= 100 ? 'done' : progress_pct > 0 ? 'in_progress' : 'todo',
    progress_pct,
    target_date: null,
    period: null,
    color: null,
    position_index: position,
    created_at: CREATED,
    updated_at: CREATED,
    updated_by: 'user',
    ...extra,
  };
  const {
    user_id: _user,
    parent_goal_id: _parent,
    period: _period,
    created_at: _at,
    ...rest
  } = goal;
  return {
    goal,
    cell: {
      ...rest,
      id: uuid(n + 500),
      goal_node_id: goal.id,
      parent_cell_id: parent === null ? null : uuid(parent + 500),
    },
  };
}

function reminder(n: number, extra: Partial<Reminder> = {}): Reminder {
  return {
    id: uuid(n),
    user_id: USER,
    board_id: BOARD,
    cell_id: null,
    goal_node_id: uuid(22),
    cadence: 'contextual',
    message: '점심에 15분만 걸어 볼까요?',
    reason_context: '야근이 많은 주',
    scheduled_for: '2027-03-15T09:00:00+00:00',
    status: 'pending',
    created_at: CREATED,
    updated_at: CREATED,
    ...extra,
  };
}

const log = (
  goal: number,
  previous_pct: number,
  new_pct: number,
  extra: Partial<ProgressLog> = {},
) =>
  ({
    id: uuid(7000 + goal + new_pct),
    cell_id: uuid(goal + 500),
    goal_node_id: uuid(goal),
    delta_note: null,
    previous_pct,
    new_pct,
    source: 'widget',
    habit_date: null,
    habit_checked: null,
    is_undo: false,
    logged_at: '2027-03-15T01:00:00+00:00',
    ...extra,
  }) satisfies ProgressLog;

/** 21 due tomorrow, 22 a daily habit, 23 done, 24 not started; areas 12 before 11. */
function tables(extra: Tables = {}): Tables {
  const rows = [
    pair(10, 'core', null, 4, { progress_pct: 35 }),
    pair(11, 'sub', 10, 1, { progress_pct: 50, title: '건강', color: '#112233' }),
    pair(12, 'sub', 10, 0, { title: '커리어' }),
    pair(21, 'action', 11, 0, { target_date: '2027-03-16', title: '검진 예약', progress_pct: 30 }),
    pair(22, 'action', 11, 1, { title: '걷기', color: '#abcdef' }),
    pair(23, 'action', 11, 2, { progress_pct: 100 }),
    pair(24, 'action', 12, 0),
  ];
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
  return {
    boards: [board as unknown as Row],
    goal_nodes: rows.map((row) => row.goal as unknown as Row),
    cells: rows.map((row) => row.cell as unknown as Row),
    goal_repeat_rules: [
      {
        id: uuid(8022),
        user_id: USER,
        board_id: BOARD,
        goal_node_id: uuid(22),
        effective_from: '2027-03-01',
        kind: 'daily',
        weekdays: null,
        times_per_week: null,
        created_at: CREATED,
      },
    ],
    profiles: [{ user_id: USER, ...DEFAULT_REMINDER_SETTINGS, reminders_enabled: true }],
    ...extra,
  };
}

describe('reminder settings', () => {
  it('are the defaults (off) without a profile and need a login', async () => {
    const { reminders } = fakeClient({});
    expect(await reminders.getSettings()).toEqual(DEFAULT_REMINDER_SETTINGS);
    await expect(fakeClient({}, { signedIn: false }).reminders.getSettings()).rejects.toMatchObject(
      { code: 'session_expired' },
    );
  });

  it('turn off with one call, creating the profile when there is none', async () => {
    const existing = fakeClient(tables());
    expect(await existing.reminders.updateSettings({ reminders_enabled: false })).toEqual(
      DEFAULT_REMINDER_SETTINGS,
    );
    expect(existing.writes()).toEqual([
      { target: 'profiles.update', args: { reminders_enabled: false } },
    ]);
    const fresh = fakeClient({});
    expect(await fresh.reminders.updateSettings({ reminders_enabled: true })).toMatchObject({
      reminders_enabled: true,
    });
    expect(fresh.writes().at(-1)).toEqual({
      target: 'profiles.insert',
      args: { user_id: USER, reminders_enabled: true },
    });
  });

  it('refuse empty and out-of-range changes before asking the server', async () => {
    const { reminders, writes } = fakeClient(tables());
    for (const bad of [{}, { reminder_daily_max: 9 }, { reminder_quiet_end_min: 1440 }]) {
      await expect(reminders.updateSettings(bad)).rejects.toMatchObject({ code: 'invalid_input' });
    }
    expect(writes()).toEqual([]);
  });
});

describe('choosing and planning', () => {
  it('returns nothing while reminders are off', async () => {
    const { reminders } = fakeClient(tables({ profiles: [] }));
    expect(await reminders.getCurrent([BOARD], CLOCK)).toBeNull();
    expect(await reminders.getPlan([BOARD], CLOCK)).toEqual([]);
  });

  it('uses the board, stored reminders and what this phone has shown', async () => {
    const { reminders } = fakeClient(tables());
    expect(await reminders.getCurrent([BOARD], CLOCK)).toMatchObject({
      kind: 'due_soon',
      goal_id: uuid(21),
      message: '‘검진 예약’ 내일까지예요. 오늘 조금 해 볼까요?',
    });
    const shown = { goal_id: uuid(21), shown_at: CLOCK.now, dismissed: false };
    expect(await reminders.getCurrent([BOARD], CLOCK, [shown])).toBeNull();
    const [today, tomorrow] = await reminders.getPlan([BOARD], CLOCK);
    expect(today).toMatchObject({ goal_id: uuid(21), local_time: '19:00' });
    expect(tomorrow).toMatchObject({ kind: 'habit_due', local_date: '2027-03-16' });

    const withAi = fakeClient(tables({ reminders: [reminder(1) as unknown as Row] }));
    expect(await withAi.reminders.getCurrent([BOARD], CLOCK)).toMatchObject({
      reminder_id: uuid(1),
      kind: 'contextual',
    });
    const answered = reminder(1, { status: 'dismissed' }) as unknown as Row;
    expect(
      await fakeClient(tables({ reminders: [answered] })).reminders.getCurrent([BOARD], CLOCK),
    ).toBeNull();
  });

  it('ignores a board that does not exist', async () => {
    const { reminders } = fakeClient(tables());
    expect(await reminders.getCurrent(['nope', uuid(2)], CLOCK)).toBeNull();
  });
});

describe('stored reminders', () => {
  it('lists, dismisses and marks shown; a missing one is an error', async () => {
    const { reminders, writes } = fakeClient(
      tables({ reminders: [reminder(1), reminder(2, { status: 'sent' })] as unknown as Row[] }),
    );
    expect((await reminders.listReminders({ statuses: ['sent'] })).map((r) => r.id)).toEqual([
      uuid(2),
    ]);
    await reminders.dismiss(uuid(1));
    await reminders.markShown(uuid(2), CLOCK.now);
    expect(writes().map((call) => call.args)).toEqual([
      { status: 'dismissed' },
      { status: 'sent', scheduled_for: CLOCK.now },
    ]);
    await expect(reminders.dismiss(uuid(99))).rejects.toMatchObject({ code: 'not_found' });
  });

  const suggestion = (goal: number | null, reminder_id: string | null = null) => ({
    reminder_id,
    board_id: BOARD,
    goal_id: goal === null ? null : uuid(goal),
    message: '해 볼까요?',
    reason: '내일까지예요',
    show_at: CLOCK.now,
  });

  it('answers: accept starts the goal, later touches nothing, complete finishes it', async () => {
    const accept = fakeClient(tables());
    await accept.reminders.respond(suggestion(24), 'accept', CLOCK);
    expect(accept.writes()).toEqual([
      {
        target: 'update_progress',
        args: { p_cell_id: uuid(524), p_status: 'in_progress', p_source: 'widget' },
      },
      {
        target: 'reminders.insert',
        args: {
          user_id: USER,
          board_id: BOARD,
          goal_node_id: uuid(24),
          message: '해 볼까요?',
          reason_context: '내일까지예요',
          scheduled_for: CLOCK.now,
          status: 'accepted',
        },
      },
    ]);

    const later = fakeClient(tables({ reminders: [reminder(1) as unknown as Row] }));
    await later.reminders.respond(suggestion(21, uuid(1)), 'later', CLOCK);
    expect(later.writes()).toEqual([
      { target: 'reminders.update', args: { status: 'dismissed', scheduled_for: CLOCK.now } },
    ]);

    const complete = fakeClient(tables());
    await complete.reminders.respond(suggestion(22), 'complete', CLOCK);
    expect(complete.writes().map((call) => call.target)).toEqual([
      'set_habit_check',
      'reminders.insert',
    ]);
    await expect(
      complete.reminders.respond(suggestion(null), 'complete', CLOCK),
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('accepting never reopens a finished goal', async () => {
    const { reminders, writes } = fakeClient(tables());
    await reminders.respond(suggestion(23), 'accept', CLOCK);
    expect(writes().map((call) => call.target)).toEqual(['reminders.insert']);
  });

  it('a full reminder table does not fail the tap, other errors do', async () => {
    const full = fakeClient(tables(), { insertError: { message: 'too_many_reminders: x' } });
    await expect(full.reminders.respond(suggestion(24), 'accept', CLOCK)).resolves.toBeUndefined();
    const broken = fakeClient(tables(), { insertError: { message: 'Failed to fetch' } });
    await expect(broken.reminders.respond(suggestion(24), 'later', CLOCK)).rejects.toMatchObject({
      code: 'offline',
    });
  });
});

describe('quick actions', () => {
  it('completes a goal or checks a habit, and repeats safely', async () => {
    const { actions, writes } = fakeClient(tables());
    await actions.complete(uuid(21), CLOCK);
    await actions.complete(uuid(22), CLOCK);
    await actions.complete(uuid(23), CLOCK);
    expect(writes()).toEqual([
      {
        target: 'update_progress',
        args: { p_cell_id: uuid(521), p_status: 'done', p_source: 'widget' },
      },
      {
        target: 'set_habit_check',
        args: {
          p_goal_id: uuid(22),
          p_date: '2027-03-15',
          p_checked: true,
          p_source: 'widget',
        },
      },
    ]);
  });

  it('refuses a goal calculated from others and one that is gone', async () => {
    const { actions } = fakeClient(tables());
    await expect(actions.complete(uuid(11), CLOCK)).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(actions.complete(uuid(99), CLOCK)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('undoes to the progress before the completion', async () => {
    const undo = async (logs: ProgressLog[]) => {
      const fake = fakeClient(tables({ progress_logs: logs as unknown as Row[] }));
      await fake.actions.undoComplete(uuid(23), CLOCK);
      return fake.writes()[0]?.args;
    };
    // A note written after the completion does not hide it.
    const note = log(23, 100, 100, { logged_at: '2027-03-15T02:00:00+00:00' });
    expect(await undo([note, log(23, 40, 100)])).toEqual({
      p_cell_id: uuid(523),
      p_progress_pct: 40,
      p_source: 'widget',
      p_is_undo: true,
    });
    expect(await undo([log(23, 0, 100)])).toMatchObject({ p_progress_pct: 0, p_status: 'todo' });
    await expect(undo([])).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('undo of an open goal changes nothing; a habit loses today’s check', async () => {
    const { actions, writes } = fakeClient(tables());
    await actions.undoComplete(uuid(21), CLOCK);
    await actions.undoComplete(uuid(22), CLOCK);
    expect(writes()).toMatchObject([{ target: 'set_habit_check', args: { p_checked: false } }]);
  });
});

describe('widget snapshot', () => {
  it('holds today’s picks, overall and per-area progress in one object', async () => {
    const { widgets } = fakeClient(
      tables({ reminders: [reminder(2, { status: 'sent' }) as unknown as Row] }),
    );
    const snapshot = await widgets.getSnapshot(BOARD, CLOCK);
    expect(WidgetSnapshotSchema.strict().parse(snapshot)).toEqual(snapshot);
    expect(snapshot).toMatchObject({
      state: 'active',
      board: { id: BOARD, title: '2027 계획' },
      date: '2027-03-15',
      overall_progress_pct: 35,
      done_count: 0,
      areas: [
        { title: '커리어', progress_pct: 0, color: null },
        { title: '건강', progress_pct: 50, color: '#112233' },
      ],
      recent_reminder: { id: uuid(2), goal_id: uuid(22) },
      updated_at: CLOCK.now,
    });
    expect(
      snapshot.today_focus_goals.map((goal) => [
        goal.title,
        goal.kind,
        goal.color,
        goal.reason_text,
      ]),
    ).toEqual([
      ['걷기', 'habit', '#abcdef', '오늘 하는 날이에요'],
      ['검진 예약', 'goal', '#112233', '내일까지예요'],
      ['목표 24', 'goal', null, '아직 시작 전이에요'],
    ]);
  });

  it('shows no reminder that is old, about a finished goal or turned off', async () => {
    const recent = async (row: Partial<Reminder>, extra: Tables = {}) =>
      (
        await fakeClient(
          tables({
            reminders: [reminder(2, { status: 'sent', ...row }) as unknown as Row],
            ...extra,
          }),
        ).widgets.getSnapshot(BOARD, CLOCK)
      ).recent_reminder;
    expect(await recent({})).not.toBeNull();
    expect(await recent({ scheduled_for: '2027-03-14T09:00:00+00:00' })).toBeNull();
    expect(await recent({ goal_node_id: uuid(23) })).toBeNull();
    expect(await recent({ board_id: uuid(2) })).toBeNull();
    expect(await recent({}, { profiles: [] })).toBeNull();
  });

  it('carries no user data when signed out or without a board', async () => {
    const { widgets } = fakeClient(tables());
    const none = await widgets.getSnapshot(null, CLOCK);
    expect(WidgetSnapshotSchema.parse(none)).toEqual(emptyWidgetSnapshot('no_board', CLOCK));
    expect((await widgets.getSnapshot(uuid(2), CLOCK)).state).toBe('no_board');
    expect(emptyWidgetSnapshot('signed_out', CLOCK)).toMatchObject({ board: null, areas: [] });
  });

  it('completes and undoes with one call that returns a new summary', async () => {
    const { widgets, writes } = fakeClient(tables());
    expect((await widgets.complete(BOARD, uuid(22), CLOCK)).state).toBe('active');
    await widgets.undo(BOARD, uuid(22), CLOCK);
    expect(writes().map((call) => (call.args as Row).p_checked)).toEqual([true, false]);
  });
});
