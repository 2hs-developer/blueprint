/**
 * Contextual reminders (issue #5, REQ-16): which one, if any, is worth
 * showing at a given moment.
 *
 * Pure and deterministic: nothing here reads the clock or the device time
 * zone. The caller passes the instant and the UTC offset.
 *
 * THE RULE
 *
 * 1. Nothing is shown when reminders are off, during quiet hours, or once
 *    the daily maximum of the local date is used up. Every reminder in
 *    `history` with that local date counts, answered or not.
 *
 * 2. A reminder the user asked their AI for (`pending`, a `reminders` row)
 *    comes first once its time has come. One that falls in quiet hours waits
 *    until they end. It is dropped when its goal is finished (or, for a
 *    habit, checked today), when its board is archived or not among `boards`,
 *    and when it is more than 24 hours late.
 *
 * 3. Otherwise a reminder is made from the user's own goals, unless what is
 *    left of the daily maximum is needed for AI reminders still due today.
 *    Candidates come from today's list (`pickTodayGoals`), so the reminder
 *    and "오늘 할 것" never disagree:
 *      - `due_soon`   target date is today or within 3 days (REMIND_DUE_DAYS)
 *      - `habit_due`  a habit planned today and not checked
 *      - `stale`      started, and untouched for longer than its period allows
 *    Never: finished goals, goals already worked on today, overdue goals (a
 *    missed date is shown in the app, not pushed), goals not started without
 *    a near date, brand-new and archived boards.
 *
 * 4. The same goal rests between reminders (REST_DAYS), longer after the user
 *    answered "미룰게요".
 *
 * 5. Order: `due_soon` first, nearest date first. Then habits and stale goals
 *    together, the one reminded longest ago first (never reminded before
 *    all), so a daily habit cannot crowd out everything else. Ties: habits
 *    first, then the order of today's list.
 */
import type {
  Board,
  GoalRepeatRule,
  HabitCheck,
  Reminder,
  ReminderSettings,
} from '@blueprint/shared-types';
import { addDays } from '../habits/dates.js';
import type { HabitDay } from '../habits/rules.js';
import {
  calendarDaysBetween,
  localDateOf,
  pickTodayGoals,
  rankHabits,
  summarizeActivity,
  summarizeHabits,
  type TodayGoalLike,
  type TodayLog,
  type TodayPick,
} from '../progress/today.js';

export const REMIND_DUE_DAYS = 3;
/** An AI reminder older than this is no longer worth showing. */
export const REMINDER_EXPIRES_HOURS = 24;
/** How far ahead `planReminders` looks by default. */
export const REMINDER_PLAN_DAYS = 7;
/** When a rule reminder is planned by default: late enough for "아직 안 했어요" to be true. */
export const DEFAULT_REMINDER_TIMES: readonly string[] = ['19:00'];

export type RuleReminderKind = 'due_soon' | 'habit_due' | 'stale';
/** `contextual`: written by the user's AI, stored in `reminders`. */
export type ReminderKind = RuleReminderKind | 'contextual';

/** Days between two reminders of one goal; `dismissed` after "미룰게요". */
export const REST_DAYS: Record<RuleReminderKind, { shown: number; dismissed: number }> = {
  due_soon: { shown: 2, dismissed: 3 },
  habit_due: { shown: 1, dismissed: 3 },
  stale: { shown: 7, dismissed: 14 },
};
/** The longest rest: how much history a caller has to load. */
export const REMINDER_HISTORY_DAYS = 14;

const MS_PER_MINUTE = 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;

/** Everything about one board the rule reads. */
export interface ReminderBoard<T extends TodayGoalLike = TodayGoalLike> {
  board: Pick<Board, 'id' | 'year' | 'period_end' | 'is_archived'>;
  goals: readonly T[];
  /** Today's logs plus each goal's latest change before today, any order. */
  logs: readonly TodayLog[];
  rules: Parameters<typeof summarizeHabits>[0] & readonly Pick<GoalRepeatRule, 'goal_node_id'>[];
  /** At least the checks of this Monday-Sunday week. */
  checks: readonly Pick<HabitCheck, 'goal_node_id' | 'check_date'>[];
}

/** A stored reminder that has not been shown yet. */
export type PendingReminder = Pick<
  Reminder,
  'id' | 'board_id' | 'goal_node_id' | 'message' | 'reason_context' | 'scheduled_for'
>;

/** A reminder that was shown. */
export interface ReminderHistoryEntry {
  goal_id: string | null;
  shown_at: string;
  /** The user answered "미룰게요". */
  dismissed: boolean;
}

/** The moment to decide for; `TodayClock` of the client fits. */
export interface ReminderClock {
  /** ISO 8601 instant. */
  now: string;
  /** Local time minus UTC in minutes: 540 for Korea. */
  utcOffsetMinutes: number;
}

export interface ReminderInput<T extends TodayGoalLike = TodayGoalLike> {
  boards: readonly ReminderBoard<T>[];
  pending: readonly PendingReminder[];
  history: readonly ReminderHistoryEntry[];
  settings: ReminderSettings;
  clock: ReminderClock;
}

export interface ReminderSuggestion {
  /** Stable for the same reminder on the same day; use it as the notification id. */
  key: string;
  /** The `reminders` row, or null for one made by the rule. */
  reminder_id: string | null;
  kind: ReminderKind;
  board_id: string;
  goal_id: string | null;
  /** The whole text to show. */
  message: string;
  /** Why this one, in one short line (REQ-16-2). Null when an AI gave none. */
  reason: string | null;
  /** When to show it: the instant, and the same moment on the user's clock. */
  show_at: string;
  local_date: string;
  /** HH:MM */
  local_time: string;
}

function localMinute(ms: number, utcOffsetMinutes: number): number {
  const minutes = Math.floor(ms / MS_PER_MINUTE) + utcOffsetMinutes;
  return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/**
 * Whether a minute of the local day (0-1439) is quiet. The span may cross
 * midnight; the same start and end means there are no quiet hours.
 */
export function isQuietMinute(
  minute: number,
  settings: Pick<ReminderSettings, 'reminder_quiet_start_min' | 'reminder_quiet_end_min'>,
): boolean {
  const start = settings.reminder_quiet_start_min;
  const end = settings.reminder_quiet_end_min;
  if (start === end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** The first moment at or after `ms` that is not quiet. */
function afterQuiet(ms: number, settings: ReminderSettings, utcOffsetMinutes: number): number {
  const minute = localMinute(ms, utcOffsetMinutes);
  if (!isQuietMinute(minute, settings)) return ms;
  const wait = (settings.reminder_quiet_end_min - minute + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return (Math.floor(ms / MS_PER_MINUTE) + wait) * MS_PER_MINUTE;
}

/** Why a goal is worth a reminder, and the full message around its title. */
function describe(
  kind: RuleReminderKind,
  pick: TodayPick<TodayGoalLike>,
  habit: HabitDay | undefined,
): { reason: string; message: string } {
  const title = `‘${pick.goal.title}’`;
  if (kind === 'due_soon') {
    const reason =
      pick.days_left === 0
        ? '오늘까지예요'
        : pick.days_left === 1
          ? '내일까지예요'
          : `${pick.days_left}일 남았어요`;
    return { reason, message: `${title} ${reason}. 오늘 조금 해 볼까요?` };
  }
  if (kind === 'habit_due') {
    if (habit && habit.week_target !== null) {
      const done = habit.week_done ?? 0;
      const reason =
        done === 0
          ? `이번 주 ${habit.week_target}번 하기로 했어요`
          : `이번 주 ${habit.week_target}번 중 ${done}번 했어요`;
      return { reason, message: `${title} ${reason}. 오늘 한 번 해 볼까요?` };
    }
    const reason = '오늘 하는 날이에요';
    return { reason, message: `${title} ${reason}. 지금 해 볼까요?` };
  }
  const reason =
    pick.days_untouched === null ? '한동안 그대로예요' : `${pick.days_untouched}일째 그대로예요`;
  return { reason, message: `${title} ${reason}. 오늘 10분만 해 볼까요?` };
}

function kindOf(pick: TodayPick<unknown>): RuleReminderKind | null {
  if (pick.done_today || pick.progressed_today) return null;
  if (pick.reason === 'habit_due' || pick.reason === 'stale') return pick.reason;
  if (pick.reason === 'due_soon' && pick.days_left !== null && pick.days_left <= REMIND_DUE_DAYS) {
    return 'due_soon';
  }
  return null;
}

function decide(input: ReminderInput, allowRules: boolean): ReminderSuggestion | null {
  const { boards, settings, clock } = input;
  const { utcOffsetMinutes } = clock;
  const now = Date.parse(clock.now);
  // Also throws on an invalid instant or offset.
  const today = localDateOf(clock.now, utcOffsetMinutes);
  const minute = localMinute(now, utcOffsetMinutes);
  if (!settings.reminders_enabled || isQuietMinute(minute, settings)) return null;

  // The phone and the server may both report the same showing; count it once.
  const used = new Set(
    input.history
      .filter((entry) => localDateOf(entry.shown_at, utcOffsetMinutes) === today)
      .map((entry) => `${entry.goal_id}|${Date.parse(entry.shown_at)}`),
  ).size;
  if (used >= settings.reminder_daily_max) return null;

  const habitsByBoard = new Map(
    boards.map((item) => [
      item.board.id,
      summarizeHabits(item.rules, item.checks, item.board, today),
    ]),
  );
  const suggestion = (
    value: Omit<ReminderSuggestion, 'key' | 'show_at' | 'local_date' | 'local_time'>,
  ): ReminderSuggestion => ({
    key: value.reminder_id ?? `${value.kind}:${value.goal_id}:${today}`,
    ...value,
    show_at: new Date(now).toISOString(),
    local_date: today,
    local_time: `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`,
  });

  // Rule 2: reminders the user's AI wrote.
  const wanted = input.pending
    .filter((item) => {
      const home = boards.find(({ board }) => board.id === item.board_id);
      if (!home || home.board.is_archived) return false;
      if (item.goal_node_id === null) return true;
      const goal = home.goals.find(({ id }) => id === item.goal_node_id);
      if (!goal || goal.status === 'done' || goal.progress_pct >= 100) return false;
      return habitsByBoard.get(item.board_id)?.get(goal.id)?.checked !== true;
    })
    .map((item) => ({ item, at: Date.parse(item.scheduled_for) }))
    .filter(({ at }) => now - at <= REMINDER_EXPIRES_HOURS * 60 * MS_PER_MINUTE)
    .sort((a, b) => a.at - b.at || (a.item.id < b.item.id ? -1 : 1));
  const ready = wanted.find(({ at }) => at <= now)?.item;
  if (ready) {
    return suggestion({
      reminder_id: ready.id,
      kind: 'contextual',
      board_id: ready.board_id,
      goal_id: ready.goal_node_id,
      message: ready.message,
      reason: ready.reason_context,
    });
  }
  if (!allowRules) return null;

  const reserved = wanted.filter(({ at }) => {
    const shown = new Date(afterQuiet(at, settings, utcOffsetMinutes)).toISOString();
    return localDateOf(shown, utcOffsetMinutes) === today;
  }).length;
  if (used + reserved >= settings.reminder_daily_max) return null;

  // Rules 3 to 5: a reminder from the user's own goals.
  const lastShown = new Map<string, ReminderHistoryEntry>();
  for (const entry of input.history) {
    const at = Date.parse(entry.shown_at);
    if (entry.goal_id === null || at > now) continue;
    const current = lastShown.get(entry.goal_id);
    const currentAt = current ? Date.parse(current.shown_at) : Number.NEGATIVE_INFINITY;
    // The same showing reported twice: the answer wins.
    if (at > currentAt || (at === currentAt && entry.dismissed)) {
      lastShown.set(entry.goal_id, entry);
    }
  }
  const candidates = boards.flatMap((item) => {
    const habits = habitsByBoard.get(item.board.id)!;
    const list = pickTodayGoals({
      goals: item.goals,
      activity: summarizeActivity(item.logs, today, utcOffsetMinutes),
      today,
      utcOffsetMinutes,
      habits,
      habitRanks: rankHabits(
        item.rules,
        item.checks,
        item.board,
        item.logs,
        today,
        utcOffsetMinutes,
      ),
      archived: item.board.is_archived,
      limit: Number.POSITIVE_INFINITY,
    });
    return list.picks.flatMap((pick) => {
      const kind = kindOf(pick);
      if (kind === null) return [];
      const last = lastShown.get(pick.goal.id);
      const rested = last
        ? calendarDaysBetween(localDateOf(last.shown_at, utcOffsetMinutes), today)
        : Number.POSITIVE_INFINITY;
      if (rested < REST_DAYS[kind][last?.dismissed ? 'dismissed' : 'shown']) return [];
      return [{ board_id: item.board.id, pick, kind, rested, habit: habits.get(pick.goal.id) }];
    });
  });
  const rank = (kind: RuleReminderKind) => (kind === 'stale' ? 1 : 0);
  // Array.sort is stable, so remaining ties keep the order of today's list.
  candidates.sort((a, b) => {
    if ((a.kind === 'due_soon') !== (b.kind === 'due_soon')) return a.kind === 'due_soon' ? -1 : 1;
    if (a.kind === 'due_soon') return a.pick.days_left! - b.pick.days_left!;
    if (a.rested !== b.rested) return a.rested > b.rested ? -1 : 1;
    return rank(a.kind) - rank(b.kind);
  });
  const best = candidates[0];
  if (!best) return null;
  return suggestion({
    reminder_id: null,
    kind: best.kind,
    board_id: best.board_id,
    goal_id: best.pick.goal.id,
    ...describe(best.kind, best.pick, best.habit),
  });
}

/** The reminder worth showing at `clock.now`, or null. See the file header. */
export function pickReminder(input: ReminderInput): ReminderSuggestion | null {
  return decide(input, true);
}

export interface ReminderPlanOptions {
  /** Local dates to cover, today included. Default 7. */
  days?: number;
  /** Local times (HH:MM) at which a rule reminder may be shown. */
  times?: readonly string[];
}

function minuteOf(time: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new RangeError(`invalid time: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * The reminders to schedule on the phone from now on, in time order. Each is
 * what `pickReminder` would answer at that moment if nothing changed until
 * then, with the earlier ones of the plan counted as shown. Rebuild the plan
 * and replace the scheduled notifications whenever goals, reminders or
 * settings change: a plan made before a goal was finished would still name it.
 */
export function planReminders(
  input: ReminderInput,
  options: ReminderPlanOptions = {},
): ReminderSuggestion[] {
  const { settings, clock } = input;
  const { utcOffsetMinutes } = clock;
  const now = Date.parse(clock.now);
  const today = localDateOf(clock.now, utcOffsetMinutes);
  const days = Math.max(0, Math.floor(options.days ?? REMINDER_PLAN_DAYS));
  const times = (options.times ?? DEFAULT_REMINDER_TIMES).map(minuteOf);
  if (!settings.reminders_enabled || days === 0) return [];

  const localMidnight = (date: string) =>
    Date.parse(`${date}T00:00:00Z`) - utcOffsetMinutes * MS_PER_MINUTE;
  const end = localMidnight(addDays(today, days));
  // Moment -> whether a rule reminder may be shown then.
  const moments = new Map<number, boolean>();
  for (const item of input.pending) {
    const at = Math.max(now, Date.parse(item.scheduled_for));
    moments.set(afterQuiet(at, settings, utcOffsetMinutes), false);
  }
  for (let day = 0; day < days; day += 1) {
    const midnight = localMidnight(addDays(today, day));
    for (const minute of times) moments.set(midnight + minute * MS_PER_MINUTE, true);
  }

  const plan: ReminderSuggestion[] = [];
  let { pending } = input;
  const history = [...input.history];
  for (const [at, allowRules] of [...moments].sort(([a], [b]) => a - b)) {
    if (at < now || at >= end) continue;
    const next = decide(
      { ...input, pending, history, clock: { now: new Date(at).toISOString(), utcOffsetMinutes } },
      allowRules,
    );
    if (!next) continue;
    plan.push(next);
    pending = pending.filter((item) => item.id !== next.reminder_id);
    history.push({ goal_id: next.goal_id, shown_at: next.show_at, dismissed: false });
  }
  return plan;
}
