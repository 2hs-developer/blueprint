import type { ReminderResponse, TodayClock } from '@blueprint/client';
import {
  DEFAULT_REMINDER_TIMES,
  REMINDER_HISTORY_DAYS,
  isQuietMinute,
  type ReminderHistoryEntry,
  type ReminderSuggestion,
} from '@blueprint/core';
import type { ReminderSettings } from '@blueprint/shared-types';

/** What travels inside a notification: enough to answer it without a connection. */
export interface ReminderPayload {
  user_id: string;
  item: ReminderSuggestion;
}

/** An answer that has not reached the server yet. */
export interface WaitingAnswer {
  item: ReminderSuggestion;
  response: ReminderResponse;
  /** The clock of the tap: "완료!" belongs to that day, however late it is sent. */
  clock: TodayClock;
  /** Sent before without a clear outcome: the server may already have it. */
  attempted: boolean;
}

/** Everything about reminders this phone keeps, for one user. */
export interface DeviceState {
  version: 1;
  user_id: string;
  /** HH:MM */
  time: string;
  hide_names: boolean;
  /** `fire_at`: when the phone was asked to show it (ms). */
  plan: { item: ReminderSuggestion; fire_at: number }[];
  /** Shown here; the server does not know about those. */
  shown: ReminderHistoryEntry[];
  waiting: WaitingAnswer[];
  /** Notifications already answered: the phone may deliver one tap twice. */
  answered: { key: string; at: string }[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** A moment that is already here is shown a little later, not refused. */
const SOON_MS = 5000;

export const newDeviceState = (userId: string): DeviceState => ({
  version: 1,
  user_id: userId,
  time: DEFAULT_REMINDER_TIMES[0]!,
  hide_names: false,
  plan: [],
  shown: [],
  waiting: [],
  answered: [],
});

/** Null for anything this version did not write. */
export function parseDeviceState(text: string | null): DeviceState | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<DeviceState> | null;
    const lists = [value?.plan, value?.shown, value?.waiting, value?.answered];
    return value?.version === 1 && typeof value.user_id === 'string' && lists.every(Array.isArray)
      ? (value as DeviceState)
      : null;
  } catch {
    return null;
  }
}

/** When the phone should show it: its date and time on the phone's own clock. */
export function fireTime(
  item: Pick<ReminderSuggestion, 'local_date' | 'local_time'>,
  now: number,
): number {
  const [year, month, day] = item.local_date.split('-').map(Number) as [number, number, number];
  const [hour, minute] = item.local_time.split(':').map(Number) as [number, number];
  return Math.max(new Date(year, month - 1, day, hour, minute).getTime(), now + SOON_MS);
}

/**
 * The saved notifications whose time has passed were shown, even when nobody
 * answered. Those with a stored reminder are told to the server (`mark`), the
 * others are remembered here.
 */
export function splitShown(state: DeviceState, now: number) {
  const past = state.plan.filter((entry) => entry.fire_at <= now).map((entry) => entry.item);
  const answered = new Set(state.answered.map((entry) => entry.key));
  const quiet = past.filter((item) => !answered.has(item.key));
  return {
    keys: new Set(past.map((item) => item.key)),
    mark: quiet.flatMap((item) =>
      item.reminder_id === null ? [] : [{ id: item.reminder_id, shown_at: item.show_at }],
    ),
    shown: quiet
      .filter((item) => item.reminder_id === null)
      .map((item) => ({ goal_id: item.goal_id, shown_at: item.show_at, dismissed: false })),
  };
}

/** Forgets what no rule looks at any more. */
export function prune(state: DeviceState, now: number): DeviceState {
  const since = now - (REMINDER_HISTORY_DAYS + 1) * MS_PER_DAY;
  const recent = (at: string) => Date.parse(at) >= since;
  return {
    ...state,
    shown: state.shown.filter((entry) => recent(entry.shown_at)),
    answered: state.answered.filter((entry) => recent(entry.at)),
    waiting: state.waiting.filter((entry) => recent(entry.clock.now)),
  };
}

/** The state after an answer; the same state when it was answered before. */
export function withAnswer(
  state: DeviceState,
  item: ReminderSuggestion,
  response: ReminderResponse,
  clock: TodayClock,
): DeviceState {
  if (state.answered.some((entry) => entry.key === item.key)) return state;
  return {
    ...state,
    plan: state.plan.filter((entry) => entry.item.key !== item.key),
    shown: [
      ...state.shown,
      { goal_id: item.goal_id, shown_at: item.show_at, dismissed: response === 'later' },
    ],
    waiting: [...state.waiting, { item, response, clock, attempted: false }],
    answered: [...state.answered, { key: item.key, at: clock.now }],
  };
}

/**
 * The plan without what an answer still on its way already settles: a goal
 * that was completed, a stored reminder that was answered.
 */
export function withoutAnswered(
  plan: readonly ReminderSuggestion[],
  waiting: readonly WaitingAnswer[],
): ReminderSuggestion[] {
  const done = new Set(
    waiting.filter((entry) => entry.response === 'complete').map((entry) => entry.item.goal_id),
  );
  const rows = new Set(waiting.map((entry) => entry.item.reminder_id));
  return plan.filter(
    (item) =>
      !(item.goal_id !== null && done.has(item.goal_id)) &&
      !(item.reminder_id !== null && rows.has(item.reminder_id)),
  );
}

/** Where a tap on the notification leads: the plan, with the sheet of its goal. */
export function reminderPath(
  item: Pick<ReminderSuggestion, 'board_id' | 'goal_id' | 'reminder_id'>,
): string {
  const query = [
    `board=${item.board_id}`,
    ...(item.goal_id ? [`goal=${item.goal_id}`] : []),
    ...(item.reminder_id ? [`reminder=${item.reminder_id}`] : []),
    'tab=plan',
  ].join('&');
  return `/?${query}`;
}

/** The payload of one of our notifications; null for anything else. */
export function parsePayload(value: unknown): ReminderPayload | null {
  const { user_id, item } = (value ?? {}) as Partial<ReminderPayload>;
  return typeof user_id === 'string' &&
    typeof item?.key === 'string' &&
    typeof item.board_id === 'string'
    ? { user_id, item }
    : null;
}

/** "오후 7시" */
function hourLabel(hour: number): string {
  if (hour === 0) return '밤 12시';
  if (hour === 12) return '낮 12시';
  return hour < 12 ? `오전 ${hour}시` : `오후 ${hour - 12}시`;
}

/** "HH:MM" as minutes after midnight, and back. */
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const clockTime = (minutes: number) =>
  [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');

/** The same for minutes after midnight, or "HH:MM". */
export function timeLabel(time: number | string): string {
  const minutes = typeof time === 'number' ? time : minutesOf(time);
  const rest = minutes % 60;
  return `${hourLabel(Math.floor(minutes / 60))}${rest ? ` ${rest}분` : ''}`;
}

export const isQuietTime = (
  time: string,
  settings: Pick<ReminderSettings, 'reminder_quiet_start_min' | 'reminder_quiet_end_min'>,
) => isQuietMinute(minutesOf(time), settings);
