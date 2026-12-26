import { AppError, COPY, type TodayClock } from '@blueprint/client';
import type { ReminderHistoryEntry, ReminderSuggestion } from '@blueprint/core';
import { DEFAULT_REMINDER_SETTINGS, type Reminder } from '@blueprint/shared-types';
import { describe, expect, it, vi } from 'vitest';
import {
  createReminderEngine,
  type NotificationPermission,
  type NotificationRequest,
} from '../src/reminders/engine';
import {
  fireTime,
  parseDeviceState,
  parsePayload,
  reminderPath,
  clockTime,
  minutesOf,
  timeLabel,
  isQuietTime,
} from '../src/reminders/model';

const NOW = '2026-12-26T03:00:00.000Z';
const HOUR = 60 * 60 * 1000;

/** A reminder `hours` after NOW, on the clock of the machine that runs the test. */
function reminder(key: string, hours: number, more: Partial<ReminderSuggestion> = {}) {
  const at = new Date(Date.parse(NOW) + hours * HOUR);
  const two = (value: number) => String(value).padStart(2, '0');
  return {
    key,
    reminder_id: null,
    kind: 'stale',
    board_id: 'board-1',
    goal_id: `goal-${key}`,
    message: `‘${key}’ 해 볼까요?`,
    reason: null,
    show_at: at.toISOString(),
    local_date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`,
    local_time: `${two(at.getHours())}:${two(at.getMinutes())}`,
    ...more,
  } satisfies ReminderSuggestion;
}

function setup(stored: Map<string, string> = new Map()) {
  const phone = {
    permission: 'granted' as NotificationPermission,
    scheduled: new Map<string, NotificationRequest>(),
    visible: new Set<string>(),
  };
  const server = {
    settings: { ...DEFAULT_REMINDER_SETTINGS, reminders_enabled: true },
    plan: [] as ReminderSuggestion[],
    rows: [] as Pick<Reminder, 'goal_node_id' | 'scheduled_for' | 'status'>[],
    online: true,
    now: NOW,
  };
  const log: string[] = [];
  const told: string[] = [];
  const api = {
    getSettings: vi.fn(async () => server.settings),
    updateSettings: vi.fn(async (changes: object) => {
      server.settings = { ...server.settings, ...changes };
      return server.settings;
    }),
    getPlan: vi.fn(
      async (
        _boards: readonly string[],
        _clock: TodayClock,
        _shown?: readonly ReminderHistoryEntry[],
      ) => {
        log.push('plan');
        return server.plan;
      },
    ),
    markShown: vi.fn(async () => undefined),
    respond: vi.fn(async (item: { goal_id: string | null; show_at: string }) => {
      server.rows.push({
        goal_node_id: item.goal_id,
        scheduled_for: item.show_at,
        status: 'accepted',
      });
    }),
    listReminders: vi.fn(async () => server.rows as Reminder[]),
  };
  const clock = (): TodayClock => ({
    now: server.now,
    today: server.now.slice(0, 10),
    utcOffsetMinutes: 0,
  });
  const create = () =>
    createReminderEngine({
      api,
      boardIds: async () => ['board-1'],
      clock,
      online: () => server.online,
      inLine: (_goal, run) => run(),
      tell: (message) => void told.push(message),
      store: {
        getItem: async (key) => stored.get(key) ?? null,
        setItem: async (key, value) => void stored.set(key, value),
        removeItem: async (key) => void stored.delete(key),
      },
      notifier: {
        permission: async () => phone.permission,
        requestPermission: async () => phone.permission,
        scheduled: async () => [...phone.scheduled.values()].map(({ id, at }) => ({ id, at })),
        async schedule(request) {
          log.push(`schedule ${request.id}`);
          phone.scheduled.set(request.id, request);
        },
        async cancel(id) {
          log.push(`cancel ${id}`);
          phone.scheduled.delete(id);
        },
        dismiss: async (id) => void phone.visible.delete(id),
        async removeAll() {
          phone.scheduled.clear();
          phone.visible.clear();
        },
        onResponse: () => () => undefined,
      },
    });
  return { phone, server, log, told, api, stored, create, engine: create() };
}

const payload = (item: ReminderSuggestion, user_id = 'me') => ({ user_id, item });

describe('planning', () => {
  it('schedules the plan and replaces it only once the new one is here', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5), reminder('b', 29)];
    await t.engine.start('me');
    expect([...t.phone.scheduled.keys()]).toEqual(['a', 'b']);
    expect(t.phone.scheduled.get('a')?.at).toBe(Date.parse(NOW) + 5 * HOUR);

    t.log.length = 0;
    t.server.plan = [reminder('c', 5)];
    await t.engine.sync();
    expect(t.log).toEqual(['plan', 'cancel a', 'cancel b', 'schedule c']);
  });

  it('keeps the old notifications when the new plan cannot be read', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    t.api.getPlan.mockRejectedValueOnce(new AppError('offline'));
    await t.engine.sync();
    expect([...t.phone.scheduled.keys()]).toEqual(['a']);
  });

  it('reports what was shown: stored ones to the server, others with the next plan', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 1), reminder('row', 2, { reminder_id: 'row' })];
    await t.engine.start('me');
    t.phone.scheduled.clear(); // both have rung
    t.server.now = new Date(Date.parse(NOW) + 3 * HOUR).toISOString();
    t.server.plan = [];
    await t.engine.sync();
    expect(t.api.markShown.mock.calls).toEqual([['row', reminder('row', 2).show_at]]);
    expect(t.api.getPlan.mock.lastCall?.[2]).toEqual([
      { goal_id: 'goal-a', shown_at: reminder('a', 1).show_at, dismissed: false },
    ]);
  });

  it('does not take away one whose time has come but that the phone shows late', async () => {
    const t = setup();
    t.server.plan = [reminder('late', 1)];
    await t.engine.start('me');
    t.server.now = new Date(Date.parse(NOW) + HOUR + 60_000).toISOString();
    t.server.plan = [];
    await t.engine.sync();
    await t.engine.sync();
    expect([...t.phone.scheduled.keys()]).toEqual(['late']);
  });

  it('plans nothing and counts nothing as shown without permission', async () => {
    const t = setup();
    t.phone.permission = 'denied';
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    expect(t.phone.scheduled.size).toBe(0);
    expect(t.api.getPlan).not.toHaveBeenCalled();
    expect(t.engine.getSnapshot().permission).toBe('denied');
  });

  it('hides the goal in the text when asked to', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    expect(t.phone.scheduled.get('a')?.body).toContain('‘a’');
    await t.engine.setOnPhone({ hide_names: true, time: '08:00' });
    await t.engine.sync();
    expect(t.phone.scheduled.get('a')?.body).toBe(COPY.reminders.hidden);
    expect(t.api.getPlan.mock.lastCall).toHaveLength(4);
    expect(t.api.getPlan.mock.lastCall?.at(3)).toEqual({ times: ['08:00'] });
  });
});

describe('turning on and off', () => {
  it('stays off when the phone refuses', async () => {
    const t = setup();
    t.server.settings.reminders_enabled = false;
    await t.engine.start('me');
    t.phone.permission = 'denied';
    expect(await t.engine.turnOn()).toBe('denied');
    expect(t.api.updateSettings).not.toHaveBeenCalled();
    t.phone.permission = 'granted';
    expect(await t.engine.turnOn()).toBe('granted');
    expect(t.engine.getSnapshot().settings?.reminders_enabled).toBe(true);
  });

  it('removes everything when turned off, also when the connection breaks then', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    t.api.getSettings.mockRejectedValue(new AppError('offline'));
    await t.engine.turnOff();
    expect(t.phone.scheduled.size).toBe(0);
    expect(t.stored.size).toBe(0);
  });
});

describe('answers', () => {
  it('sends an answer once, with the clock of the tap, however often it is delivered', async () => {
    const t = setup();
    const item = reminder('a', 0);
    t.server.plan = [item];
    await t.engine.start('me');
    t.server.online = false;
    t.server.now = '2026-12-26T23:50:00.000Z';
    expect(await t.engine.receive(payload(item), 'complete')).toBeNull();
    await t.engine.receive(payload(item), 'complete');
    expect(t.api.respond).not.toHaveBeenCalled();
    expect(t.told).toEqual([COPY.reminders.kept]);

    // The app is closed, and opened the next day with a connection.
    t.server.online = true;
    t.server.now = '2026-12-27T01:00:00.000Z';
    const reopened = t.create();
    await reopened.start('me');
    await reopened.receive(payload(item), 'complete');
    await reopened.sync();
    expect(t.api.respond).toHaveBeenCalledTimes(1);
    expect(t.api.respond.mock.calls[0]).toMatchObject([
      { key: 'a' },
      'complete',
      { today: '2026-12-26' },
    ]);
    expect(t.told.at(-1)).toBe(COPY.toast.completed);
  });

  it('does not repeat an answer that arrived although the reply was lost', async () => {
    const t = setup();
    const item = reminder('a', 0);
    await t.engine.start('me');
    await t.engine.setOnPhone({});
    const arrive = t.api.respond.getMockImplementation()!;
    t.api.respond.mockImplementationOnce(async (answered) => {
      await arrive(answered);
      throw new AppError('offline');
    });
    await t.engine.receive(payload(item), 'accept');
    await t.engine.sync();
    await t.engine.sync();
    expect(t.api.respond).toHaveBeenCalledTimes(1);
    expect(parseDeviceState(t.stored.get('bp-reminders')!)?.waiting).toEqual([]);
  });

  it('gives up an answer whose goal is gone, and keeps one that may still work', async () => {
    const t = setup();
    await t.engine.start('me');
    t.api.respond
      .mockRejectedValueOnce(new AppError('not_found'))
      .mockRejectedValueOnce(new AppError('unknown'));
    await t.engine.receive(payload(reminder('gone', 0)), 'complete');
    await t.engine.sync();
    await t.engine.receive(payload(reminder('later', 0)), 'later');
    await t.engine.sync();
    await t.engine.sync();
    expect(t.api.respond.mock.calls.map(([item]) => (item as ReminderSuggestion).key)).toEqual([
      'gone',
      'later',
      'later',
    ]);
  });

  it('does not remind of a goal whose completion is still waiting', async () => {
    const t = setup();
    const item = reminder('a', 0);
    await t.engine.start('me');
    t.api.respond.mockRejectedValue(new AppError('unknown'));
    t.server.plan = [reminder('again', 24, { goal_id: item.goal_id }), reminder('b', 24)];
    await t.engine.receive(payload(item), 'complete');
    await t.engine.sync();
    expect([...t.phone.scheduled.keys()]).toEqual(['b']);
  });

  it('opens the goal on a tap, also before anybody is known to be signed in', async () => {
    const t = setup();
    const item = reminder('a', 5);
    t.server.plan = [item];
    await t.engine.start('me');
    const closed = t.create();
    expect(await closed.receive(payload(item), 'open')).toBe(
      '/?board=board-1&goal=goal-a&tab=plan',
    );
  });
});

describe('another user on the same phone', () => {
  it('finds nothing after signing out', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    t.phone.visible.add('a');
    await t.engine.leave();
    expect(t.phone.scheduled.size + t.phone.visible.size + t.stored.size).toBe(0);
    expect(await t.engine.receive(payload(reminder('a', 5)), 'open')).toBeNull();
  });

  it('removes what an earlier user left, before anything else', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    t.api.getSettings.mockRejectedValue(new AppError('offline'));
    const next = t.create();
    await next.start('someone-else');
    expect(t.phone.scheduled.size + t.stored.size).toBe(0);
    expect(await next.receive(payload(reminder('a', 5)), 'complete')).toBeNull();
    expect(t.api.respond).not.toHaveBeenCalled();
  });

  it('throws away a plan that was being made while signing out', async () => {
    const t = setup();
    let answer: (plan: ReminderSuggestion[]) => void = () => undefined;
    t.api.getPlan.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const planning = t.engine.start('me');
    await vi.waitFor(() => expect(t.api.getPlan).toHaveBeenCalled());
    await t.engine.leave();
    answer([reminder('a', 5)]);
    await planning;
    expect(t.phone.scheduled.size + t.stored.size).toBe(0);
  });

  it('keeps everything while the login is only unreadable', async () => {
    const t = setup();
    t.server.plan = [reminder('a', 5)];
    await t.engine.start('me');
    t.engine.pause();
    await t.engine.sync();
    expect(t.phone.scheduled.size).toBe(1);
    expect(t.stored.size).toBe(1);
  });
});

describe('small rules', () => {
  it('shows a moment that has just passed a little later', () => {
    const now = Date.parse(NOW);
    expect(fireTime(reminder('a', 0), now)).toBe(now + 5000);
  });

  it('leads to the goal and the reminder', () => {
    expect(reminderPath({ board_id: 'b', goal_id: 'g', reminder_id: 'r' })).toBe(
      '/?board=b&goal=g&reminder=r&tab=plan',
    );
    expect(reminderPath({ board_id: 'b', goal_id: null, reminder_id: null })).toBe(
      '/?board=b&tab=plan',
    );
  });

  it('ignores what it did not write', () => {
    expect(parsePayload({ user_id: 'me' })).toBeNull();
    expect(parsePayload(undefined)).toBeNull();
    expect(parseDeviceState('{broken')).toBeNull();
    expect(parseDeviceState('{"version":2}')).toBeNull();
  });

  it('names times and knows quiet ones', () => {
    expect([0, 480, 720, 1140, 1170].map(timeLabel)).toEqual([
      '밤 12시',
      '오전 8시',
      '낮 12시',
      '오후 7시',
      '오후 7시 30분',
    ]);
    expect(isQuietTime('22:00', DEFAULT_REMINDER_SETTINGS)).toBe(true);
    expect(isQuietTime('19:00', DEFAULT_REMINDER_SETTINGS)).toBe(false);
  });
});

it('keeps the minutes of a chosen time', () => {
  expect(['00:00', '07:05', '19:30', '23:59'].map(minutesOf)).toEqual([0, 425, 1170, 1439]);
  expect([0, 425, 1170, 1439].map(clockTime)).toEqual(['00:00', '07:05', '19:30', '23:59']);
  expect(timeLabel(425)).toBe('오전 7시 5분');
});
