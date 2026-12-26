import {
  DEFAULT_REMINDER_SETTINGS,
  type GoalNode,
  type ReminderSettings,
} from '@blueprint/shared-types';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  isQuietMinute,
  pickReminder,
  planReminders,
  type PendingReminder,
  type ReminderBoard,
  type ReminderHistoryEntry,
  type ReminderInput,
  type TodayLog,
} from '../src/index.js';
import { deepFreeze, goal, resetIds, uuid } from './helpers.js';

beforeEach(resetIds);

// 2027-03-15 is a Monday. Helper goals were created on 2027-01-01.
const TODAY = '2027-03-15';
const at = (date: string, time = '19:00') => `${date}T${time}:00+09:00`;
const ON: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, reminders_enabled: true };
const BOARD = { id: uuid(900002), year: 2027, period_end: null, is_archived: false };

interface Options {
  now?: string;
  offset?: number;
  logs?: TodayLog[];
  rules?: ReminderBoard['rules'];
  checks?: ReminderBoard['checks'];
  archived?: boolean;
  pending?: PendingReminder[];
  history?: ReminderHistoryEntry[];
  settings?: Partial<ReminderSettings>;
}

function input(goals: GoalNode[], options: Options = {}): ReminderInput {
  return {
    boards: [
      {
        board: { ...BOARD, is_archived: options.archived ?? false },
        goals,
        logs: options.logs ?? [],
        rules: options.rules ?? [],
        checks: options.checks ?? [],
      },
    ],
    pending: options.pending ?? [],
    history: options.history ?? [],
    settings: { ...ON, ...options.settings },
    clock: { now: options.now ?? at(TODAY), utcOffsetMinutes: options.offset ?? 540 },
  };
}
const run = (goals: GoalNode[], options?: Options) => pickReminder(input(goals, options));

const log = (target: GoalNode, from: number, to: number, logged_at: string): TodayLog => ({
  goal_node_id: target.id,
  previous_pct: from,
  new_pct: to,
  logged_at,
});
const daily = (target: GoalNode) => ({
  goal_node_id: target.id,
  effective_from: '2027-03-01',
  kind: 'daily' as const,
  weekdays: null,
  times_per_week: null,
});
const shown = (target: GoalNode, date: string, dismissed = false): ReminderHistoryEntry => ({
  goal_id: target.id,
  shown_at: at(date),
  dismissed,
});
const pending = (target: GoalNode | null, when: string, n = 1): PendingReminder => ({
  id: uuid(5000 + n),
  board_id: BOARD.id,
  goal_node_id: target?.id ?? null,
  message: `AI 제안 ${n}`,
  reason_context: '야근이 많은 주',
  scheduled_for: when,
});

/** A core goal, one area and the given action goals. */
function plan(...overrides: Partial<GoalNode>[]) {
  const core = goal('core', null);
  const area = goal('sub', core);
  const actions = overrides.map((item) => goal('action', area, item));
  return { goals: [core, area, ...actions], actions: actions as [GoalNode, ...GoalNode[]] };
}

describe('messages', () => {
  it.each([
    [TODAY, '‘책 읽기’ 오늘까지예요. 오늘 조금 해 볼까요?'],
    ['2027-03-16', '‘책 읽기’ 내일까지예요. 오늘 조금 해 볼까요?'],
    ['2027-03-18', '‘책 읽기’ 3일 남았어요. 오늘 조금 해 볼까요?'],
  ])('due soon: %s', (target_date, message) => {
    const { goals, actions } = plan({ title: '책 읽기', target_date });
    expect(run(goals)).toMatchObject({
      kind: 'due_soon',
      goal_id: actions[0].id,
      board_id: BOARD.id,
      reminder_id: null,
      message,
      show_at: '2027-03-15T10:00:00.000Z',
      local_date: TODAY,
      local_time: '19:00',
      key: `due_soon:${actions[0].id}:${TODAY}`,
    });
  });

  it('habits: a planned day, and a weekly count before and after the first check', () => {
    const { goals, actions } = plan({ title: '달리기' });
    expect(run(goals, { rules: [daily(actions[0])] })?.message).toBe(
      '‘달리기’ 오늘 하는 날이에요. 지금 해 볼까요?',
    );
    const weekly = { ...daily(actions[0]), kind: 'weekly_count' as const, times_per_week: 3 };
    expect(run(goals, { rules: [weekly] })?.message).toBe(
      '‘달리기’ 이번 주 3번 하기로 했어요. 오늘 한 번 해 볼까요?',
    );
    expect(
      run(goals, {
        now: at('2027-03-17'),
        rules: [weekly],
        checks: [{ goal_node_id: actions[0].id, check_date: TODAY }],
      })?.message,
    ).toBe('‘달리기’ 이번 주 3번 중 1번 했어요. 오늘 한 번 해 볼까요?');
  });

  it('long untouched', () => {
    const { goals, actions } = plan({ title: '이력서', progress_pct: 40 });
    const logs = [log(actions[0], 10, 40, at('2027-03-03'))];
    expect(run(goals, { logs })).toMatchObject({
      kind: 'stale',
      reason: '12일째 그대로예요',
      message: '‘이력서’ 12일째 그대로예요. 오늘 10분만 해 볼까요?',
    });
  });
});

describe('when nothing is worth showing', () => {
  it('is silent while reminders are off, which is the default', () => {
    const { goals } = plan({ target_date: TODAY });
    expect(run(goals)).not.toBeNull();
    expect(run(goals, { settings: DEFAULT_REMINDER_SETTINGS })).toBeNull();
    expect(planReminders(input(goals, { settings: DEFAULT_REMINDER_SETTINGS }))).toEqual([]);
  });

  it('never names a finished goal', () => {
    const { goals, actions } = plan(
      { target_date: TODAY, progress_pct: 100 },
      { progress_pct: 100 },
    );
    expect(run(goals)).toBeNull();
    expect(run(goals, { logs: [log(actions[0], 40, 100, at(TODAY, '09:00'))] })).toBeNull();
    expect(run(goals, { pending: [pending(actions[0], at(TODAY, '18:00'))] })).toBeNull();
  });

  it('leaves a goal alone that was worked on today, and a habit checked today', () => {
    const { goals, actions } = plan({ target_date: TODAY, progress_pct: 40 });
    expect(run(goals, { logs: [log(actions[0], 10, 40, at(TODAY, '09:00'))] })).toBeNull();
    const habit = plan({ progress_pct: 5 });
    const checked = {
      rules: [daily(habit.actions[0])],
      checks: [{ goal_node_id: habit.actions[0].id, check_date: TODAY }],
    };
    expect(run(habit.goals, checked)).toBeNull();
    expect(
      run(habit.goals, { ...checked, pending: [pending(habit.actions[0], at(TODAY, '18:00'))] }),
    ).toBeNull();
  });

  it('does not push overdue, far away, merely unstarted or recently touched goals', () => {
    const { goals, actions } = plan(
      { target_date: '2027-03-14' },
      { target_date: '2027-03-19' },
      {},
      { progress_pct: 30 },
    );
    expect(run(goals, { logs: [log(actions[3]!, 0, 30, at('2027-03-14'))] })).toBeNull();
  });

  it('skips a habit on a day it is not planned', () => {
    const { goals, actions } = plan({});
    const tuesdays = { ...daily(actions[0]), kind: 'weekdays' as const, weekdays: [2] };
    expect(run(goals, { rules: [tuesdays] })).toBeNull();
    expect(run(goals, { rules: [tuesdays], now: at('2027-03-16') })?.kind).toBe('habit_due');
  });

  it('is silent for brand-new, archived and empty boards', () => {
    expect(run(plan({}, {}).goals)).toBeNull();
    const { goals } = plan({ target_date: TODAY });
    expect(run(goals, { archived: true })).toBeNull();
    expect(run([])).toBeNull();
    expect(pickReminder({ ...input([]), boards: [] })).toBeNull();
  });
});

describe('quiet hours', () => {
  it('crosses midnight, includes the start and excludes the end', () => {
    const { goals } = plan({ target_date: TODAY });
    const early = plan({ target_date: TODAY });
    expect(run(goals, { now: at(TODAY, '20:59') })).not.toBeNull();
    expect(run(goals, { now: at(TODAY, '21:00') })).toBeNull();
    expect(run(early.goals, { now: at(TODAY, '00:30') })).toBeNull();
    expect(run(early.goals, { now: at(TODAY, '07:59') })).toBeNull();
    expect(run(early.goals, { now: at(TODAY, '08:00') })).not.toBeNull();
  });

  it('may lie inside one day or be empty', () => {
    const span = (reminder_quiet_start_min: number, reminder_quiet_end_min: number) => ({
      reminder_quiet_start_min,
      reminder_quiet_end_min,
    });
    expect([539, 540, 599, 600].map((m) => isQuietMinute(m, span(540, 600)))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(isQuietMinute(0, span(0, 0))).toBe(false);
  });

  it('uses the time zone of the caller, not of the device or the server', () => {
    const { goals } = plan({ target_date: '2027-03-16' });
    // 23:30 on the 15th in Korea is 09:30 on the 15th in New York (UTC-5).
    const now = '2027-03-15T14:30:00Z';
    expect(run(goals, { now, offset: 540 })).toBeNull();
    expect(run(goals, { now, offset: -300 })).toMatchObject({
      local_date: '2027-03-15',
      local_time: '09:30',
      reason: '내일까지예요',
    });
  });
});

describe('daily maximum and rest', () => {
  it('counts everything shown on the local date, answered or not', () => {
    const { goals, actions } = plan({ target_date: TODAY }, { target_date: TODAY });
    const history = [{ ...shown(actions[1]!, TODAY), shown_at: at(TODAY, '09:00') }];
    expect(run(goals, { history })).toBeNull();
    expect(run(goals, { history, settings: { reminder_daily_max: 2 } })?.goal_id).toBe(
      actions[0].id,
    );
    expect(run(goals, { history: [shown(actions[1]!, '2027-03-14')] })).not.toBeNull();
  });

  it('counts one showing once when the phone and the server both report it', () => {
    const { goals, actions } = plan({ target_date: TODAY }, { target_date: TODAY });
    const one = { ...shown(actions[1]!, TODAY), shown_at: at(TODAY, '09:00') };
    const same = { ...one, shown_at: '2027-03-15T00:00:00.000Z', dismissed: true };
    expect(run(goals, { history: [one, same], settings: { reminder_daily_max: 2 } })).toMatchObject(
      { goal_id: actions[0].id },
    );
  });

  it.each([
    ['stale', 6, false, false],
    ['stale', 7, false, true],
    ['stale', 13, true, false],
    ['stale', 14, true, true],
    ['due_soon', 1, false, false],
    ['due_soon', 2, false, true],
    ['due_soon', 2, true, false],
    ['due_soon', 3, true, true],
    ['habit_due', 1, false, true],
    ['habit_due', 2, true, false],
    ['habit_due', 3, true, true],
  ] as const)('%s, %i days after (dismissed: %s): %s', (kind, days, dismissed, expected) => {
    const { goals, actions } = plan(
      kind === 'due_soon' ? { target_date: TODAY } : { progress_pct: 30 },
    );
    const date = `2027-03-${String(15 - days).padStart(2, '0')}`;
    const result = run(goals, {
      history: [shown(actions[0], date, dismissed)],
      rules: kind === 'habit_due' ? [daily(actions[0])] : [],
    });
    expect(result?.kind ?? null).toBe(expected ? kind : null);
  });
});

describe('order', () => {
  it('puts the nearest date first, then habits, then stale goals', () => {
    const { goals, actions } = plan(
      { progress_pct: 30 },
      {},
      { target_date: '2027-03-17' },
      { target_date: '2027-03-16' },
    );
    const rules = [daily(actions[1]!)];
    const order: (string | null | undefined)[] = [];
    let left = goals;
    for (let i = 0; i < 4; i += 1) {
      const next = run(left, { rules });
      order.push(next?.goal_id);
      left = left.filter((item) => item.id !== next?.goal_id);
    }
    expect(order).toEqual([actions[3]!.id, actions[2]!.id, actions[1]!.id, actions[0].id]);
  });

  it('names the most urgent habit first, as the home does', () => {
    const { goals, actions } = plan({}, {});
    const monday = { ...daily(actions[1]!), kind: 'weekdays' as const, weekdays: [1] };
    expect(run(goals, { rules: [daily(actions[0]), monday] })?.goal_id).toBe(actions[1]!.id);
  });

  it('does not let a daily habit crowd out a stale goal', () => {
    const { goals, actions } = plan({}, { progress_pct: 30 });
    const kinds = planReminders(input(goals, { rules: [daily(actions[0])] })).map((r) => r.kind);
    expect(kinds).toEqual([
      'habit_due',
      'stale',
      'habit_due',
      'habit_due',
      'habit_due',
      'habit_due',
      'habit_due',
    ]);
  });

  it('gives the same answer for any row order and does not change its input', () => {
    const { goals, actions } = plan(
      { progress_pct: 30 },
      { progress_pct: 50 },
      { target_date: '2027-03-17' },
    );
    const options = { logs: [log(actions[0], 0, 30, at('2027-03-01'))] };
    const frozen = deepFreeze(input(goals, options));
    expect(pickReminder(frozen)).toEqual(pickReminder(frozen));
    expect(pickReminder(input([...goals].reverse(), options))).toEqual(pickReminder(frozen));
    expect(planReminders(frozen)).toEqual(planReminders(input([...goals].reverse(), options)));
  });
});

describe('reminders written by the user’s AI', () => {
  it('come first once their time has come, in their own words', () => {
    const { goals, actions } = plan({ target_date: TODAY }, {});
    expect(run(goals, { pending: [pending(actions[1]!, at(TODAY, '18:00'))] })).toMatchObject({
      key: uuid(5001),
      reminder_id: uuid(5001),
      kind: 'contextual',
      goal_id: actions[1]!.id,
      message: 'AI 제안 1',
      reason: '야근이 많은 주',
    });
  });

  it('keep their place in the daily maximum when they are still to come today', () => {
    const { goals, actions } = plan({ target_date: TODAY }, {});
    const later = [pending(actions[1]!, at(TODAY, '20:00'))];
    expect(run(goals, { pending: later })).toBeNull();
    expect(run(goals, { pending: later, settings: { reminder_daily_max: 2 } })?.kind).toBe(
      'due_soon',
    );
    // One that waits for the morning does not count for today.
    const night = [pending(actions[1]!, at(TODAY, '23:00'))];
    expect(run(goals, { pending: night })?.kind).toBe('due_soon');
  });

  it('expire after a day and are dropped for unknown boards and goals', () => {
    const { goals, actions } = plan({});
    expect(run(goals, { pending: [pending(actions[0], at('2027-03-14'))] })).not.toBeNull();
    expect(run(goals, { pending: [pending(actions[0], at('2027-03-14', '18:59'))] })).toBeNull();
    const due = at(TODAY, '18:00');
    expect(run(goals, { pending: [{ ...pending(null, due), board_id: uuid(1) }] })).toBeNull();
    expect(run(goals, { pending: [{ ...pending(null, due), goal_node_id: uuid(77) }] })).toBeNull();
    expect(run(goals, { pending: [pending(null, due)] })?.goal_id).toBeNull();
    expect(run(goals, { pending: [pending(null, due)], archived: true })).toBeNull();
  });
});

describe('planReminders', () => {
  it('plans one a day at 19:00, counting down and resting as days pass', () => {
    const { goals } = plan({ title: '발표', target_date: '2027-03-19' });
    const result = planReminders(input(goals, { now: at(TODAY, '10:00') }));
    expect(result.map((r) => [r.local_date, r.local_time, r.reason])).toEqual([
      ['2027-03-16', '19:00', '3일 남았어요'],
      ['2027-03-18', '19:00', '내일까지예요'],
    ]);
  });

  it('moves an AI reminder out of quiet hours and never repeats it', () => {
    const { goals, actions } = plan({});
    const result = planReminders(
      input(goals, {
        now: at(TODAY, '10:00'),
        pending: [
          pending(actions[0], at(TODAY, '23:00'), 1),
          pending(actions[0], at('2027-03-18', '12:30'), 2),
          pending(actions[0], at('2027-04-18', '12:30'), 3),
        ],
      }),
    );
    expect(result.map((r) => [r.reminder_id, r.local_date, r.local_time])).toEqual([
      [uuid(5001), '2027-03-16', '08:00'],
      [uuid(5002), '2027-03-18', '12:30'],
    ]);
  });

  it('starts from now, respects the maximum and takes other times', () => {
    const { goals, actions } = plan({}, {}, {});
    const rules = actions.map(daily);
    const base = input(goals, {
      rules,
      now: at(TODAY, '12:00'),
      settings: { reminder_daily_max: 2 },
    });
    const result = planReminders(base, { days: 2, times: ['09:00', '13:00', '18:00', '22:00'] });
    expect(result.map((r) => `${r.local_date} ${r.local_time}`)).toEqual([
      '2027-03-15 13:00',
      '2027-03-15 18:00',
      '2027-03-16 09:00',
      '2027-03-16 13:00',
    ]);
    expect(planReminders(base, { days: 0 })).toEqual([]);
    expect(() => planReminders(base, { times: ['7pm'] })).toThrow(/invalid time/);
  });

  it('agrees with pickReminder at the first planned moment', () => {
    const { goals } = plan({ progress_pct: 30 }, { target_date: '2027-03-16' });
    const [first] = planReminders(input(goals, { now: at(TODAY, '10:00') }));
    expect(first).toEqual(run(goals, { now: at(TODAY, '19:00') }));
  });
});
