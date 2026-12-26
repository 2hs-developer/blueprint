import { COPY, START_COPY, type OpenedHome } from '@blueprint/client';
import { isQuietMinute, type StartWord } from '@blueprint/core';
import { useEffect, useState } from 'react';
import { useReminderEngine, useReminders } from '../reminders/provider';
import { secureStorage } from '../lib/storage';
import { canRemindOnFirstDay } from './days';

const KEY = 'blueprint.start.alarm';
const TIME = '08:00';
const MINUTE = 8 * 60;
const SAYS = START_COPY.today;

type Answer = 'no' | 'denied';
interface Answered {
  boardId: string;
  answer: Answer;
}

const parse = (text: string | null): Answered | null => {
  try {
    return text ? (JSON.parse(text) as Answered) : null;
  } catch {
    return null;
  }
};

/**
 * "아침 8시에 알려 드릴까요?" before the first day. Asked once for a plan, and
 * only when the phone will really have something to say then: an item that
 * repeats on the first day, and no quiet hours at eight. Null: nothing to ask.
 */
export function useAlarm(
  home: OpenedHome | null,
  before: StartWord | null,
  say: (text: string) => void,
) {
  const engine = useReminderEngine();
  const state = useReminders();
  /** Undefined until the phone has said what was answered. */
  const [answered, setAnswered] = useState<Answered | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    secureStorage.getItem(KEY).then(
      (text) => current && setAnswered(parse(text)),
      () => current && setAnswered(null),
    );
    return () => {
      current = false;
    };
  }, []);

  if (!engine || !home || !before || !state?.settings || answered === undefined) return null;
  if (!canRemindOnFirstDay(home.model, before)) return null;
  const { settings, permission, time } = state;
  if (settings.reminder_daily_max < 1 || isQuietMinute(MINUTE, settings)) return null;
  if (settings.reminders_enabled && permission === 'granted') {
    // Somebody who gets them at another time chose that.
    return time === TIME ? { text: SAYS.alarmSet } : null;
  }
  const boardId = home.detail.board.id;
  if (answered?.boardId === boardId) {
    return answered.answer === 'denied' ? { text: SAYS.alarmDenied } : null;
  }

  const answer = (value: Answer) => {
    const next = { boardId, answer: value };
    setAnswered(next);
    void secureStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  };
  async function yes() {
    if (busy || !engine) return;
    setBusy(true);
    try {
      await engine.setOnPhone({ time: TIME });
      if ((await engine.turnOn()) !== 'granted') answer('denied');
    } catch {
      say(COPY.toast.saveFailed);
    }
    setBusy(false);
  }
  return { text: SAYS.askAlarm(before), onYes: () => void yes(), onNo: () => answer('no') };
}
