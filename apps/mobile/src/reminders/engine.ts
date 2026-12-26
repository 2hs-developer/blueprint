import {
  COPY,
  toAppError,
  type ReminderResponse,
  type RemindersApi,
  type TodayClock,
} from '@blueprint/client';
import type { ReminderSettings } from '@blueprint/shared-types';
import type { KeyValueStore } from '../lib/chunked-storage';
import {
  fireTime,
  newDeviceState,
  parseDeviceState,
  prune,
  reminderPath,
  splitShown,
  withAnswer,
  withoutAnswered,
  type DeviceState,
  type ReminderPayload,
  type WaitingAnswer,
} from './model';

export type NotificationPermission = 'granted' | 'denied' | 'undetermined';

export interface NotificationRequest {
  id: string;
  body: string;
  /** ms */
  at: number;
  payload: ReminderPayload;
}

/** The notification library, as little of it as reminders need. */
export interface Notifier {
  permission(): Promise<NotificationPermission>;
  /** Shows the phone's own question; at once the present answer when it may not ask. */
  requestPermission(): Promise<NotificationPermission>;
  /** What is scheduled and not shown yet. */
  scheduled(): Promise<{ id: string; at: number }[]>;
  schedule(request: NotificationRequest): Promise<void>;
  cancel(id: string): Promise<void>;
  /** Takes one that was shown off the screen. */
  dismiss(id: string): Promise<void>;
  /** Everything scheduled and everything still on the lock screen. */
  removeAll(): Promise<void>;
  /** Taps, also the one that started the app. */
  onResponse(
    listener: (payload: ReminderPayload, response: ReminderResponse | 'open') => void,
  ): () => void;
}

export interface RemindersSnapshot {
  /** Null until they were read once. */
  settings: ReminderSettings | null;
  permission: NotificationPermission | null;
  time: string;
  hide_names: boolean;
  /** The settings could not be read. */
  failed: boolean;
}

export interface ReminderEngineDeps {
  api: Pick<
    RemindersApi,
    'getSettings' | 'updateSettings' | 'getPlan' | 'markShown' | 'respond' | 'listReminders'
  >;
  /** The boards reminders may come from: not the archived ones. */
  boardIds(): Promise<string[]>;
  notifier: Notifier;
  store: KeyValueStore;
  clock(): TodayClock;
  online(): boolean;
  /** Runs a change of a goal after the changes made before it; throws when it failed. */
  inLine(goalId: string | null, run: () => Promise<void>): Promise<void>;
  tell(message: string): void;
}

const STORE_KEY = 'bp-reminders';
/** Trying again changes nothing: the goal is gone, or cannot be answered this way. */
const HOPELESS = new Set(['not_found', 'invalid_input']);

const TOLD: Record<ReminderResponse, string> = {
  accept: COPY.reminders.accepted,
  later: COPY.reminders.postponed,
  complete: COPY.toast.completed,
};

/**
 * Reminders on this phone, in the order `packages/client/src/reminders/README.md`
 * asks for. Knows neither the screen nor the notification library.
 *
 * What is stored here belongs to one user. `leave` and another user's `start`
 * remove all of it, and a plan that was being made meanwhile is thrown away.
 */
export function createReminderEngine(deps: ReminderEngineDeps) {
  const { api, notifier, store } = deps;
  const listeners = new Set<() => void>();
  let snapshot: RemindersSnapshot;
  let user: string | null = null;
  let state: DeviceState | null = null;
  /** Counts the users: work begun for an earlier one must not end here. */
  let generation = 0;
  /** Writing on the phone happens one after the other. */
  let local: Promise<unknown> = store
    .getItem(STORE_KEY)
    .then((text) => void (state = parseDeviceState(text)))
    .catch(() => undefined);
  const loaded = local;
  let running: Promise<void> | null = null;
  let again = false;

  function publish(changes: Partial<RemindersSnapshot> = {}) {
    const { time, hide_names } = state ?? newDeviceState('');
    snapshot = {
      ...(snapshot ?? { settings: null, permission: null, failed: false }),
      ...changes,
      time,
      hide_names,
    };
    listeners.forEach((listener) => listener());
  }
  publish();

  function onPhone<T>(run: () => Promise<T>): Promise<T> {
    const result = local.then(run);
    local = result.catch(() => undefined);
    return result;
  }

  /** The newest state is what is written, however many writes are waiting. */
  function keep(next: DeviceState): Promise<void> {
    state = next;
    return onPhone(async () => {
      if (state) await store.setItem(STORE_KEY, JSON.stringify(state));
    });
  }

  function wipe(): Promise<void> {
    state = null;
    return onPhone(async () => {
      await notifier.removeAll();
      if (!state) await store.removeItem(STORE_KEY);
    });
  }

  /** Whether an earlier attempt did arrive: its row is written last. */
  async function arrived({ item }: WaitingAnswer): Promise<boolean> {
    // A stored reminder is only updated: answering it twice changes nothing.
    if (item.reminder_id !== null) return false;
    const rows = await api.listReminders({ since: item.show_at });
    return rows.some(
      (row) =>
        row.status !== 'pending' &&
        row.goal_node_id === item.goal_id &&
        Date.parse(row.scheduled_for) === Date.parse(item.show_at),
    );
  }

  /** Sends the answers in the order they were given. */
  async function send(mine: number) {
    for (const entry of [...(state?.waiting ?? [])]) {
      if (mine !== generation || !state || !deps.online()) return;
      const same = (other: WaitingAnswer) => other.item.key === entry.item.key;
      const { item, response, clock, attempted } = entry;
      let told = TOLD[response];
      try {
        if (!(attempted && (await arrived(entry)))) {
          if (mine !== generation || !state) return;
          await keep({
            ...state,
            waiting: state.waiting.map((one) => (same(one) ? { ...one, attempted: true } : one)),
          });
          const run = () => api.respond(item, response, clock);
          await (response === 'later' ? run() : deps.inLine(item.goal_id, run));
        }
      } catch (cause) {
        const { code, message } = toAppError(cause);
        if (code === 'offline') return;
        if (!HOPELESS.has(code)) continue;
        told = message;
      }
      if (mine !== generation || !state) return;
      await keep({ ...state, waiting: state.waiting.filter((one) => !same(one)) });
      deps.tell(told);
    }
  }

  async function replan(mine: number) {
    const gone = () => mine !== generation;
    await loaded;
    if (gone()) return;
    if (state && state.user_id !== user) await wipe();
    await send(mine);
    const [settings, permission] = await Promise.all([api.getSettings(), notifier.permission()]);
    if (gone()) return;
    publish({ settings, permission, failed: false });
    if (!settings.reminders_enabled) return wipe();
    // Nothing would be shown, so nothing may count as shown either.
    if (permission !== 'granted') {
      if (state) await keep({ ...state, plan: [] });
      return onPhone(() => notifier.removeAll());
    }

    const clock = deps.clock();
    const now = Date.parse(clock.now);
    state = prune(state ?? newDeviceState(user!), now);
    const past = splitShown(state, now);
    for (const { id, shown_at } of past.mark) {
      await api.markShown(id, shown_at).catch((cause: unknown) => {
        // Deleted meanwhile: there is nothing left to mark.
        if (toAppError(cause).code !== 'not_found') throw cause;
      });
      if (gone()) return;
    }
    if (!state) return;
    await keep({
      ...state,
      shown: [...state.shown, ...past.shown],
      plan: state.plan.filter((entry) => !past.keys.has(entry.item.key)),
    });

    const boards = await deps.boardIds();
    if (gone() || !state) return;
    const { shown, time } = state;
    const plan = await api.getPlan(boards, clock, shown, { times: [time] });
    if (gone() || !state) return;

    // Only now, with the new plan in hand, the old one goes.
    const at = Date.parse(deps.clock().now);
    const next = withoutAnswered(plan, state.waiting).map((item) => ({
      item,
      fire_at: fireTime(item, at),
    }));
    const { hide_names, user_id } = state;
    await keep({ ...state, plan: next });
    await onPhone(async () => {
      for (const old of await notifier.scheduled()) {
        // Its time has come and the phone is a little late: it counts as shown.
        if (old.at > now) await notifier.cancel(old.id);
      }
      for (const { item, fire_at } of next) {
        if (gone()) return;
        await notifier.schedule({
          id: item.key,
          body: hide_names ? COPY.reminders.hidden : item.message,
          at: fire_at,
          payload: { user_id, item },
        });
      }
    });
  }

  /** Makes the plan again. Asked for while it runs, it runs once more. */
  function sync(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        const mine = generation;
        if (!user) break;
        try {
          await replan(mine);
        } catch {
          // The old notifications stay; the next occasion tries again.
          if (mine === generation) publish({ failed: snapshot.settings === null });
        }
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    sync,

    /** Somebody is signed in. */
    start(userId: string): Promise<void> {
      if (user !== userId) {
        generation += 1;
        user = userId;
        publish({ settings: null, permission: null, failed: false });
      }
      return sync();
    },

    /** Nobody is, for now: nothing is read or sent, and nothing is lost. */
    pause() {
      generation += 1;
      user = null;
      publish({ settings: null, permission: null, failed: false });
    },

    /** Signed out or deleted: the phone forgets everything. */
    async leave(): Promise<void> {
      generation += 1;
      user = null;
      const mine = generation;
      await loaded;
      // Somebody signed in at once: `start` compares the users itself.
      if (mine !== generation) return;
      await wipe();
      publish({ settings: null, permission: null, failed: false });
    },

    /** Asks the phone first; only a "yes" turns reminders on. */
    async turnOn(): Promise<NotificationPermission> {
      const mine = generation;
      const permission = await notifier.requestPermission();
      if (mine !== generation) return permission;
      publish({ permission });
      if (permission !== 'granted') return permission;
      const settings = await api.updateSettings({ reminders_enabled: true });
      if (mine !== generation) return permission;
      publish({ settings });
      void sync();
      return permission;
    },

    async turnOff(): Promise<void> {
      const mine = generation;
      const settings = await api.updateSettings({ reminders_enabled: false });
      if (mine !== generation) return;
      publish({ settings });
      // Sends the answers that were given, then finds reminders off.
      await sync();
      if (mine !== generation) return;
      // Also when the connection broke on the way.
      await wipe();
      publish();
    },

    async setQuietHours(start: number, end: number): Promise<void> {
      const mine = generation;
      const settings = await api.updateSettings({
        reminder_quiet_start_min: start,
        reminder_quiet_end_min: end,
      });
      if (mine !== generation) return;
      publish({ settings });
      void sync();
    },

    /** The choices that only this phone knows. */
    async setOnPhone(changes: Partial<Pick<DeviceState, 'time' | 'hide_names'>>): Promise<void> {
      await loaded;
      if (!user) return;
      await keep({ ...(state ?? newDeviceState(user)), ...changes });
      publish();
      void sync();
    },

    /**
     * A tap on a notification or one of its buttons. The answer is on the phone
     * before anything is sent. Resolves with the address to open, or null.
     */
    async receive(
      { user_id, item }: ReminderPayload,
      response: ReminderResponse | 'open',
    ): Promise<string | null> {
      const clock = deps.clock();
      await loaded;
      await notifier.dismiss(item.key).catch(() => undefined);
      // Meant for somebody who is no longer here.
      if (!state || state.user_id !== user_id || (user && user !== user_id)) return null;
      if (response === 'open' || (response === 'complete' && item.goal_id === null)) {
        return reminderPath(item);
      }
      const next = withAnswer(state, item, response, clock);
      if (next === state) return null;
      await keep(next);
      if (!deps.online()) deps.tell(COPY.reminders.kept);
      void sync();
      return null;
    },
  };
}

export type ReminderEngine = ReturnType<typeof createReminderEngine>;
