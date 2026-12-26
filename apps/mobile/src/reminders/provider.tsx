import { createQuickActions, createRemindersApi, deviceClock, goalSaves } from '@blueprint/client';
import { useRouter, type Href } from 'expo-router';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useAccount } from '../account';
import { usePlanApis, type PlanApis } from '../boards';
import { isOnline, onOnlineChange } from '../lib/network';
import { notifier } from '../lib/notifications';
import { secureStorage } from '../lib/storage';
import { SESSION_KEY, onDataSaved } from '../lib/supabase';
import { createReminderEngine, type Notifier, type ReminderEngine } from './engine';

/** Changes often come several at a time; one plan is made for all of them. */
const AFTER_CHANGE_MS = 1500;

const RemindersContext = createContext<ReminderEngine | null>(null);

function createEngine(apis: PlanApis, phone: Notifier): ReminderEngine {
  const { client, boards } = apis;
  return createReminderEngine({
    api: createRemindersApi(client, apis, createQuickActions(client, 'app')),
    async boardIds() {
      const all = await boards.listBoards();
      return all.filter(({ board }) => !board.is_archived).map(({ board }) => board.id);
    },
    notifier: phone,
    store: secureStorage,
    clock: deviceClock,
    online: isOnline,
    async inLine(goalId, run) {
      if (goalId === null) return run();
      const result = await goalSaves.add(goalId, run);
      if (result.kind === 'failed') throw result.error;
    },
    tell: goalSaves.tell,
  });
}

/** Keeps the phone's reminders in step with the account and the plan. */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const apis = usePlanApis();
  const router = useRouter();
  const { status, user, profile } = useAccount();
  const [engine] = useState(() => (apis && notifier ? createEngine(apis, notifier) : null));
  /** Where a tap leads, until somebody is signed in to go there. */
  const [path, setPath] = useState<string | null>(null);

  useEffect(() => {
    if (!engine || !notifier) return;
    return notifier.onResponse((payload, response) => {
      void engine
        .receive(payload, response)
        .then((next) => next && setPath(next))
        .catch(() => undefined);
    });
  }, [engine]);

  const userId = user?.id;
  useEffect(() => {
    if (!engine) return;
    if (userId) {
      void engine.start(userId);
      return;
    }
    if (status !== 'guest') return;
    engine.pause();
    let current = true;
    // Without a connection the login may only be unreadable for now. When it is
    // gone from the phone, so is everything kept for it.
    void secureStorage
      .getItem(SESSION_KEY)
      .then((session) => {
        if (!current || session !== null) return;
        setPath(null);
        return engine.leave();
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [engine, status, userId]);

  useEffect(() => {
    if (!engine) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stops = [
      onDataSaved(() => {
        if (!engine.getSnapshot().settings?.reminders_enabled) return;
        clearTimeout(timer);
        timer = setTimeout(() => void engine.sync(), AFTER_CHANGE_MS);
      }),
      onOnlineChange(() => isOnline() && void engine.sync()),
    ];
    // Opened again: another day, time zone or device may have changed things.
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void engine.sync();
    });
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
      app.remove();
    };
  }, [engine]);

  const ready = status === 'signed_in' && !!profile?.onboarded_at;
  useEffect(() => {
    if (!path || !ready) return;
    setPath(null);
    // The home that is open already, not a second one over it.
    router.dismissTo(path as Href);
  }, [path, ready, router]);

  return <RemindersContext.Provider value={engine}>{children}</RemindersContext.Provider>;
}

/** Null where there are no notifications: in a browser. */
export const useReminderEngine = () => useContext(RemindersContext);

const nothing = () => () => undefined;

export function useReminders() {
  const engine = useReminderEngine();
  return useSyncExternalStore(
    engine?.subscribe ?? nothing,
    () => engine?.getSnapshot() ?? null,
    () => null,
  );
}
