/**
 * "오늘 할 것" — today's picks for the home screen.
 *
 * Pure and deterministic: nothing here reads the clock. The caller passes the
 * user's local date (`today`, YYYY-MM-DD) and UTC offset, so phone and web
 * compute the same list from the same server data.
 *
 * THE RULE
 *
 * 0. Start-of-day state. The list is ranked from each goal's state at the
 *    start of `today`, not its current state, so it does not reshuffle while
 *    the user works through it. Start-of-day progress is the `previous_pct`
 *    of the goal's earliest log of today (its current progress when it has no
 *    log today). "Last touched" is the latest log before today whose progress
 *    changed (`previous_pct != new_pct`; note-only logs do not count, and
 *    neither do undo logs, `is_undo`: taking a change back is not working on
 *    the goal), and falls back to the goal's `created_at`. Today's work shows
 *    up only as `done_today` / `progressed_today` on a pick.
 *
 * 1. Candidates. Only `action` goals without children (a goal with children
 *    is derived and cannot be acted on directly). A goal that was already
 *    100% at the start of today is excluded. A goal completed today therefore
 *    stays in the list, marked `done_today`. A goal that was complete and is
 *    reopened today becomes a candidate again, ranked by its current progress.
 *
 * 1h. Habits. A goal with a repeat rule (an entry in `habits`, the state of
 *    today from `habitDay`) is a habit: its progress comes from daily checks,
 *    so dates, staleness and percentages do not rank it. It is a candidate
 *    only on a day it is scheduled, while something is left to do today
 *    (`due`) or after it was checked today (then `done_today`). On other days
 *    — not a chosen weekday, outside its period, or this week's count already
 *    reached — it is not in the list. Its reason is `habit_due` and it ranks
 *    with the `due_soon` group as "due today" (key 0). The caps of rules 4 and
 *    4h apply to it.
 *
 * 1o. Order among habits (`habitRanks`, from `rankHabits`). Goals due today
 *    keep their place among the habits by board position; the places of the
 *    habits are filled in this order:
 *      1. fixed on one or two weekdays (`RARE_WEEKDAYS`): the chance does not
 *         come back soon. More weekdays than that compete like a daily habit;
 *      2. every other habit on its own day: one weekday of those it can be
 *         done on, given out so that the days are filled evenly. Whatever the
 *         user ignores, each habit due that day gets this turn every week, as
 *         long as the places are enough;
 *      3. N per week with at most `TIGHT_SPARE_DAYS` days to spare for what is
 *         left of this week's target, fewest spare days first;
 *      4. the rest.
 *    Inside each: longest unchecked first, in days since the last check or
 *    since the repeat began, but never more than `MAX_DAYS_UNCHECKED`, so an
 *    ignored habit does not hold a place forever. Ties follow a rotation that
 *    moves on every day. All of it comes from the date, the rules and the
 *    checks at the start of today: a check or uncheck made today, for
 *    whichever date, does not change the order.
 *
 * 2. Reason and order. Each candidate gets the first reason that applies; the
 *    list is ordered by reason, then by the key given, then by board position
 *    (area order, then position inside the area):
 *      a. `overdue`     — has a target date 1 to 14 days in the past
 *                         (`OVERDUE_MAX_DAYS`). Most recently missed first.
 *      b. `due_soon`    — target date is today or within 7 days
 *                         (`DUE_SOON_DAYS`). Nearest first. A habit that is
 *                         due today (`habit_due`, rule 1h) ranks here as
 *                         "today".
 *      c. `stale`       — started (progress > 0, or status `in_progress`) and
 *                         untouched for at least the stale threshold: 2 days
 *                         for a `day` goal, 7 for `week` or no period, 14 for
 *                         `month`, 30 for longer periods. Longest untouched
 *                         first (unknown counts as longest).
 *      d. `in_progress` — started, touched recently. Highest progress first.
 *      e. `not_started` — 0% and `todo`. First action of every area before
 *                         the second action of any area.
 *
 * 3. Overdue does not occupy the list forever. A goal more than 14 days past
 *    its target date leaves the deadline group and is ranked as if it had no
 *    date (c, d or e; `days_left` is still reported). And at most 2 picks
 *    (`MAX_OVERDUE_PICKS`) are `overdue` while other candidates exist.
 *
 * 4. Area spread. At most 2 picks (`MAX_PICKS_PER_AREA`) share an area (the
 *    parent sub goal) while other areas have candidates. The caps of rules 3
 *    and 4 are relaxed, the area cap first, only to fill an otherwise short
 *    list.
 *
 * 4h. Habits do not take every place. Of the `limit` places, some are kept
 *    for goals that are not habits: 1 of up to four, 2 of five, two fifths
 *    (rounded down) of any number (`placesForGoals`), but never more than
 *    there are such goals, so no place stays empty. Overdue and due-soon goals
 *    count as such goals and get these places first; the order of rule 2 does
 *    not change. A habit checked
 *    today keeps its own place, so it can be undone, and never one of these;
 *    like everything here they are given out by the state at the start of the
 *    day, to goals not done by then, so a check moves nothing.
 *
 * 5. A 0% goal can surface. When the list is full, holds no
 *    not-started goal and one exists, the lowest ranked pick that is not a
 *    deadline pick (a, b) gives its place to the first not-started goal
 *    (preferring an area with fewer than 2 picks). Not when the list holds
 *    habits and that pick is the only one of its kind: then a goal in progress
 *    would vanish from the list the day after it was started.
 *
 * 6. Brand-new board. When every action goal is 0% and not started, none has
 *    a target date, none is a habit and none has ever had a progress change
 *    before today, the
 *    list is 3 picks (`FIRST_STEP_PICKS`) from 3 different areas, the first
 *    action of each, with reason `first_step`.
 *
 * 7. Size. At most `limit` picks (default 5).
 *
 * EDGE CASES
 *  - Archived board: `state: 'archived'`, no picks.
 *  - No action goals: `state: 'no_actions'`, no picks.
 *  - Every action goal complete: `state: 'all_done'`; the picks are only the
 *    goals completed today (none on later days). A habit counts as open only
 *    while it is due today, so a board whose other goals are complete is
 *    `all_done` once today's habits are checked, and `active` again on the
 *    next day one is due.
 *  - Midnight and time zones: a log belongs to the local date of its instant
 *    shifted by `utcOffsetMinutes`. Day counts are differences of local
 *    calendar dates, never of 24 hour spans.
 */
import type { GoalPeriod, GoalRepeatRule, HabitCheck, ProgressLog } from '@blueprint/shared-types';
import { buildGoalTree, type GoalLike } from '../goal-graph/tree.js';
import { isoWeekday, weekStart } from '../habits/dates.js';
import {
  canCheckEarly,
  habitDay,
  habitPeriod,
  ruleOn,
  type HabitBoard,
  type HabitDay,
  type HabitRule,
} from '../habits/rules.js';

export const TODAY_PICK_LIMIT = 5;
export const FIRST_STEP_PICKS = 3;
export const DUE_SOON_DAYS = 7;
export const OVERDUE_MAX_DAYS = 14;
export const MAX_OVERDUE_PICKS = 2;
export const MAX_PICKS_PER_AREA = 2;
export const DEFAULT_STALE_DAYS = 7;
/** An N-per-week habit is tight with this many days to spare, or fewer. */
export const TIGHT_SPARE_DAYS = 1;
/** A habit fixed on at most this many weekdays goes first on those days. */
export const RARE_WEEKDAYS = 2;
/** Waiting longer than this does not move a habit further up. */
export const MAX_DAYS_UNCHECKED = 7;

const STALE_DAYS_BY_PERIOD: Record<GoalPeriod, number> = {
  day: 2,
  week: 7,
  month: 14,
  quarter: 30,
  half: 30,
  year: 30,
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

/** Why a goal is in today's list, most urgent first. */
export type TodayReason =
  'overdue' | 'due_soon' | 'habit_due' | 'stale' | 'in_progress' | 'not_started' | 'first_step';

export type TodayState = 'archived' | 'no_actions' | 'all_done' | 'first_steps' | 'active';

export type TodayGoalLike = GoalLike & {
  target_date?: string | null;
  period?: GoalPeriod | null;
};

/** The fields of a `progress_logs` row the rule needs. */
export type TodayLog = Pick<
  ProgressLog,
  'goal_node_id' | 'previous_pct' | 'new_pct' | 'logged_at'
> & {
  /** An undo is not a touch: it never moves "last touched". */
  is_undo?: boolean | null;
  /** Set for a habit check or uncheck: the date it is about, and which. */
  habit_date?: string | null;
  habit_checked?: boolean | null;
};

/** How a habit stands today: the fields of `habitDay(...)` the rule needs. */
export interface TodayHabit {
  /** Today can be checked (inside the period, a chosen weekday). */
  scheduled: boolean;
  checked: boolean;
  /** Something is still left to do today. */
  due: boolean;
}

/** What orders a habit among the habits due today (rule 1o), as of the start of today. */
export interface HabitRank {
  /** Fixed on at most `RARE_WEEKDAYS` weekdays. */
  rare_weekday: boolean;
  /** Today is the weekday of its weekly turn. */
  own_day: boolean;
  /**
   * N per week: days left this week, today included, minus checks still
   * needed; never below 0. Null for other rules.
   */
  spare_days: number | null;
  /** Days since the last check before today, or the start; at most `MAX_DAYS_UNCHECKED`. */
  days_unchecked: number;
  /** Place in today's rotation, 0 first; different for every habit of the board. */
  turn: number;
}

/** Progress history split around the start of the user's day. */
export interface TodayActivity {
  /** Per goal: `logged_at` of the latest progress change before today. */
  lastProgressAt: ReadonlyMap<string, string>;
  /** Every log of today (note-only ones included), in any order. */
  todayLogs: readonly TodayLog[];
}

export interface TodayInput<T extends TodayGoalLike> {
  /** Every goal of the board (core, sub and action). */
  goals: readonly T[];
  /** Build with `summarizeActivity`. */
  activity: TodayActivity;
  /** The user's local calendar date, YYYY-MM-DD. */
  today: string;
  /** Local time minus UTC in minutes: 540 for Korea. */
  utcOffsetMinutes: number;
  /**
   * Today's state of every habit goal, by goal id (rule 1h). A goal without
   * an entry is an ordinary goal.
   */
  habits?: ReadonlyMap<string, TodayHabit>;
  /** Order among habits (rule 1o), from `rankHabits`. Without it: board position. */
  habitRanks?: ReadonlyMap<string, HabitRank>;
  /** Default 5. */
  limit?: number;
  /**
   * The person chose what to do, and `goals` holds only that: every item is in
   * the list, in the same order. No limit, no "first steps".
   */
  all?: boolean;
  /** An archived board has no list. */
  archived?: boolean;
}

export interface TodayPick<T> {
  goal: T;
  /** The parent sub goal; null for an action directly under the core goal. */
  area: T | null;
  reason: TodayReason;
  /** Calendar days until the target date: 0 today, negative when past. Null without a date. */
  days_left: number | null;
  /**
   * Calendar days since the last progress change before today, or since the
   * goal was created when it never changed. Null when neither is known.
   */
  days_untouched: number | null;
  /** Progress at the start of today. */
  start_pct: number;
  /** Complete now, and it was not at the start of today. */
  done_today: boolean;
  /** Progress changed today (it may have been changed back). */
  progressed_today: boolean;
  /** A habit: completed by checking today, never by typing a percentage. */
  habit: boolean;
}

export interface TodayPicks<T> {
  state: TodayState;
  /** In display order. */
  picks: TodayPick<T>[];
  /** How many of the picks are done today. */
  done_count: number;
  /** Habits still to be done today that are not among the picks. */
  due_habits_not_shown: number;
}

/** The local calendar date (YYYY-MM-DD) of an instant for a UTC offset. */
export function localDateOf(instant: string, utcOffsetMinutes: number): string {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms) || !Number.isFinite(utcOffsetMinutes)) {
    throw new RangeError('invalid timestamp or offset');
  }
  return new Date(ms + utcOffsetMinutes * MS_PER_MINUTE).toISOString().slice(0, 10);
}

function dayNumber(date: string): number {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(ms)) throw new RangeError(`invalid date: ${date}`);
  return Math.round(ms / MS_PER_DAY);
}

/** Calendar days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function calendarDaysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Days without a progress change after which a started goal counts as stale. */
export function staleAfterDays(period: GoalPeriod | null | undefined): number {
  return period ? STALE_DAYS_BY_PERIOD[period] : DEFAULT_STALE_DAYS;
}

/**
 * Splits progress logs around the start of the user's day. Logs dated after
 * `today` (a device clock that runs behind) count as today's.
 */
export function summarizeActivity(
  logs: readonly TodayLog[],
  today: string,
  utcOffsetMinutes: number,
): TodayActivity {
  dayNumber(today);
  const lastProgressAt = new Map<string, string>();
  const todayLogs: TodayLog[] = [];
  for (const log of logs) {
    if (localDateOf(log.logged_at, utcOffsetMinutes) >= today) {
      todayLogs.push(log);
      continue;
    }
    if (log.previous_pct === log.new_pct || log.is_undo === true) continue;
    const current = lastProgressAt.get(log.goal_node_id);
    if (current === undefined || Date.parse(log.logged_at) > Date.parse(current)) {
      lastProgressAt.set(log.goal_node_id, log.logged_at);
    }
  }
  return { lastProgressAt, todayLogs };
}

interface Candidate<T> {
  goal: T;
  area: T | null;
  areaKey: string;
  reason: TodayReason;
  tier: number;
  /** Ascending inside a tier. */
  key: number;
  boardIndex: number;
  indexInArea: number;
  started: boolean;
  days_left: number | null;
  days_untouched: number | null;
  start_pct: number;
  done_today: boolean;
  progressed_today: boolean;
  habit: boolean;
}

const TIER: Record<Exclude<TodayReason, 'first_step'>, number> = {
  overdue: 0,
  due_soon: 1,
  habit_due: 1,
  stale: 2,
  in_progress: 3,
  not_started: 4,
};

function compareRank<T>(a: Candidate<T>, b: Candidate<T>): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.key !== b.key) return a.key < b.key ? -1 : 1;
  return a.boardIndex - b.boardIndex;
}

/** Rule 1o, for two habits. */
function compareHabits<T extends TodayGoalLike>(
  a: Candidate<T>,
  b: Candidate<T>,
  ranks: ReadonlyMap<string, HabitRank>,
): number {
  const [rankA, rankB] = [ranks.get(a.goal.id), ranks.get(b.goal.id)];
  if (!rankA || !rankB) return a.boardIndex - b.boardIndex;
  // [group, spare days]
  const urgency = ({ rare_weekday, own_day, spare_days }: HabitRank): [number, number] => {
    if (rare_weekday) return [0, 0];
    if (own_day) return [1, 0];
    return spare_days !== null && spare_days <= TIGHT_SPARE_DAYS ? [2, spare_days] : [3, 0];
  };
  const [groupA, spareA] = urgency(rankA);
  const [groupB, spareB] = urgency(rankB);
  return (
    groupA - groupB ||
    spareA - spareB ||
    rankB.days_unchecked - rankA.days_unchecked ||
    rankA.turn - rankB.turn
  );
}

/** All candidates in the order of rule 2, the habits among them in that of rule 1o. */
function rankAll<T extends TodayGoalLike>(
  all: readonly Candidate<T>[],
  ranks: ReadonlyMap<string, HabitRank>,
): Candidate<T>[] {
  const ranked = [...all].sort(compareRank);
  const habits = ranked.filter((item) => item.habit).sort((a, b) => compareHabits(a, b, ranks));
  let next = 0;
  return ranked.map((item) => (item.habit ? habits[next++]! : item));
}

/** How many of `limit` places are kept for goals that are not habits (rule 4h). */
export function placesForGoals(limit: number): number {
  return Math.max(1, Math.floor((limit * 2) / 5));
}

/** Greedy selection in rank order under the caps of rules 3, 4 and 4h. */
function select<T>(
  ranked: readonly Candidate<T>[],
  limit: number,
  areaCap: number,
): Candidate<T>[] {
  const taken = new Set<Candidate<T>>();
  const perArea = new Map<string, number>();
  let overdue = 0;
  let habits = 0;
  const goalCount = ranked.filter((item) => !item.habit).length;
  const habitCap = limit - Math.min(placesForGoals(limit), goalCount);
  const passes: [respectArea: boolean, respectOverdue: boolean][] = [
    [true, true],
    [false, true],
    [false, false],
  ];
  for (const [respectArea, respectOverdue] of passes) {
    for (const candidate of ranked) {
      if (taken.size >= limit) break;
      if (taken.has(candidate)) continue;
      // Never relaxed: there are enough other goals for the places it leaves.
      if (candidate.habit && habits >= habitCap) continue;
      const inArea = perArea.get(candidate.areaKey) ?? 0;
      if (respectArea && inArea >= areaCap) continue;
      if (respectOverdue && candidate.reason === 'overdue' && overdue >= MAX_OVERDUE_PICKS) {
        continue;
      }
      taken.add(candidate);
      perArea.set(candidate.areaKey, inArea + 1);
      if (candidate.reason === 'overdue') overdue += 1;
      if (candidate.habit) habits += 1;
    }
  }

  // Rule 5: keep one place for a goal that has not been started.
  if (taken.size >= limit && limit > 0 && ![...taken].some((item) => !item.started)) {
    const waiting = ranked.filter(
      (item) => !item.started && item.tier > TIER.due_soon && !taken.has(item),
    );
    const picked = ranked.filter((item) => taken.has(item));
    const ordinary = picked.filter((item) => item.tier > TIER.due_soon);
    const leaving = habits > 0 && ordinary.length < 2 ? undefined : ordinary.at(-1);
    if (waiting.length > 0 && leaving) {
      taken.delete(leaving);
      perArea.set(leaving.areaKey, (perArea.get(leaving.areaKey) ?? 1) - 1);
      const entering =
        waiting.find((item) => (perArea.get(item.areaKey) ?? 0) < areaCap) ?? waiting[0]!;
      taken.add(entering);
    }
  }
  return ranked.filter((item) => taken.has(item));
}

/** Picks today's goals for one board. See the file header for the rule. */
export function pickTodayGoals<T extends TodayGoalLike>(input: TodayInput<T>): TodayPicks<T> {
  const { goals, activity, today, utcOffsetMinutes } = input;
  const todayNumber = dayNumber(today);
  const limit = input.all
    ? Number.POSITIVE_INFINITY
    : Math.max(0, Math.floor(input.limit ?? TODAY_PICK_LIMIT));
  if (input.archived)
    return { state: 'archived', picks: [], done_count: 0, due_habits_not_shown: 0 };

  const tree = buildGoalTree(goals);

  // Earliest log of today per goal gives the start-of-day progress.
  const firstToday = new Map<string, TodayLog>();
  const changedToday = new Set<string>();
  for (const log of activity.todayLogs) {
    if (log.previous_pct !== log.new_pct) changedToday.add(log.goal_node_id);
    const current = firstToday.get(log.goal_node_id);
    if (current === undefined || Date.parse(log.logged_at) < Date.parse(current.logged_at)) {
      firstToday.set(log.goal_node_id, log);
    }
  }

  const all: Candidate<T>[] = [];
  let boardIndex = 0;
  let actionCount = 0;
  let openCount = 0;
  let habitCount = 0;
  const walk = (goal: T, area: T | null): void => {
    const children = tree.childrenOf(goal.id);
    if (goal.level === 'action' && children.length === 0) {
      actionCount += 1;
      const siblings = area ? tree.childrenOf(area.id) : [];
      const habit = input.habits?.get(goal.id);
      if (habit) {
        // Rule 1h: ranked by today's check alone.
        habitCount += 1;
        if (habit.due) openCount += 1;
        if (habit.scheduled && (habit.due || habit.checked)) {
          all.push({
            goal,
            area,
            areaKey: area?.id ?? '',
            reason: 'habit_due',
            tier: TIER.habit_due,
            key: 0,
            boardIndex,
            indexInArea: Math.max(0, siblings.indexOf(goal)),
            started: true,
            days_left: null,
            days_untouched: null,
            start_pct: firstToday.get(goal.id)?.previous_pct ?? goal.progress_pct,
            done_today: habit.checked,
            progressed_today: habit.checked,
            habit: true,
          });
        }
        boardIndex += 1;
        return;
      }
      const doneNow = goal.status === 'done' || goal.progress_pct >= 100;
      if (!doneNow) openCount += 1;
      const first = firstToday.get(goal.id);
      const dayStartPct = first ? first.previous_pct : goal.progress_pct;
      const reopened = dayStartPct >= 100 && !doneNow;
      if (dayStartPct < 100 || reopened) {
        const start_pct = reopened ? goal.progress_pct : dayStartPct;
        // Status at the start of the day is not stored; today's logs explain a change.
        const started = start_pct > 0 || (goal.status === 'in_progress' && !first);
        const touched = activity.lastProgressAt.get(goal.id) ?? goal.created_at;
        const days_untouched =
          touched === undefined
            ? null
            : Math.max(0, todayNumber - dayNumber(localDateOf(touched, utcOffsetMinutes)));
        const days_left = goal.target_date ? dayNumber(goal.target_date) - todayNumber : null;

        let reason: Exclude<TodayReason, 'first_step'>;
        let key: number;
        if (days_left !== null && days_left < 0 && days_left >= -OVERDUE_MAX_DAYS) {
          reason = 'overdue';
          key = -days_left;
        } else if (days_left !== null && days_left >= 0 && days_left <= DUE_SOON_DAYS) {
          reason = 'due_soon';
          key = days_left;
        } else if (!started) {
          reason = 'not_started';
          key = Math.max(0, siblings.indexOf(goal));
        } else if (days_untouched === null || days_untouched >= staleAfterDays(goal.period)) {
          reason = 'stale';
          key = -(days_untouched ?? Number.POSITIVE_INFINITY);
        } else {
          reason = 'in_progress';
          key = -start_pct;
        }
        all.push({
          goal,
          area,
          areaKey: area?.id ?? '',
          reason,
          tier: TIER[reason],
          key,
          boardIndex,
          indexInArea: Math.max(0, siblings.indexOf(goal)),
          started,
          days_left,
          days_untouched,
          start_pct,
          done_today: doneNow && dayStartPct < 100,
          progressed_today: changedToday.has(goal.id),
          habit: false,
        });
      }
      boardIndex += 1;
      return;
    }
    for (const child of children) walk(child, goal.level === 'sub' ? goal : area);
  };
  for (const root of tree.roots) walk(root, null);

  if (actionCount === 0) {
    return { state: 'no_actions', picks: [], done_count: 0, due_habits_not_shown: 0 };
  }

  const brandNew =
    !input.all &&
    habitCount === 0 &&
    all.length === actionCount &&
    all.every(
      (item) =>
        !item.started &&
        item.start_pct === 0 &&
        item.days_left === null &&
        !activity.lastProgressAt.has(item.goal.id),
    );

  let chosen: Candidate<T>[];
  if (brandNew) {
    const ranked = all
      .map((item) => ({ ...item, reason: 'first_step' as const, tier: 0, key: item.indexInArea }))
      .sort(compareRank);
    chosen = select(ranked, Math.min(limit, FIRST_STEP_PICKS), 1);
  } else {
    chosen = select(rankAll(all, input.habitRanks ?? new Map()), limit, MAX_PICKS_PER_AREA);
  }

  const picks = chosen.map((item): TodayPick<T> => ({
    goal: item.goal,
    area: item.area,
    reason: item.reason,
    days_left: item.days_left,
    days_untouched: item.days_untouched,
    start_pct: item.start_pct,
    done_today: item.done_today,
    progressed_today: item.progressed_today,
    habit: item.habit,
  }));
  const state: TodayState = openCount === 0 ? 'all_done' : brandNew ? 'first_steps' : 'active';
  const shown = new Set(chosen.map((item) => item.goal.id));
  return {
    state,
    picks,
    done_count: picks.filter((pick) => pick.done_today).length,
    due_habits_not_shown: all.filter(
      (item) => item.habit && !item.done_today && !shown.has(item.goal.id),
    ).length,
  };
}

/**
 * Today's state of every habit goal of a board, for `TodayInput.habits`.
 * `rules` are all rule versions of the board and `checks` at least the checks
 * of the Monday-Sunday week that holds `today` (an N-per-week rule needs the
 * whole week).
 *
 * With `madeOn` (the local date the plan was made) a habit that starts with a
 * plan that has not started yet can be done early: today then stands for the
 * first day, with a check of its own ("오늘 미리 해도 돼요").
 */
export function summarizeHabits(
  rules: readonly (HabitRule & Pick<GoalRepeatRule, 'goal_node_id'>)[],
  checks: readonly Pick<HabitCheck, 'goal_node_id' | 'check_date'>[],
  board: HabitBoard,
  today: string,
  madeOn?: string,
): Map<string, HabitDay> {
  const rulesByGoal = new Map<string, HabitRule[]>();
  for (const rule of rules) {
    rulesByGoal.set(rule.goal_node_id, [...(rulesByGoal.get(rule.goal_node_id) ?? []), rule]);
  }
  const checksByGoal = new Map<string, string[]>();
  for (const check of checks) {
    checksByGoal.set(check.goal_node_id, [
      ...(checksByGoal.get(check.goal_node_id) ?? []),
      check.check_date,
    ]);
  }
  const days = new Map<string, HabitDay>();
  for (const [goalId, goalRules] of rulesByGoal) {
    const period = habitPeriod(goalRules, board);
    if (!period) continue;
    const dates = checksByGoal.get(goalId) ?? [];
    if (madeOn !== undefined && canCheckEarly(period, today, madeOn)) {
      const first = habitDay(goalRules, period, dates, period.start);
      const checked = dates.includes(today);
      const due = first.scheduled && !checked;
      days.set(goalId, { ...first, date: today, checked, due });
    } else days.set(goalId, habitDay(goalRules, period, dates, today));
  }
  return days;
}

/**
 * How every habit of a board ranks today (rule 1o), for `TodayInput.habitRanks`.
 * `rules` and `checks` as for `summarizeHabits`. `logs` are those given to
 * `summarizeActivity`: today's take today's checks and unchecks back out, the
 * ones before today tell when a habit was last checked before this week. A
 * check of an earlier week that was taken back later still counts there.
 */
export function rankHabits(
  rules: readonly (HabitRule & Pick<GoalRepeatRule, 'goal_node_id'>)[],
  checks: readonly Pick<HabitCheck, 'goal_node_id' | 'check_date'>[],
  board: HabitBoard,
  logs: readonly TodayLog[],
  today: string,
  utcOffsetMinutes: number,
): Map<string, HabitRank> {
  const datesByGoal = new Map<string, Set<string>>();
  const datesOf = (goalId: string): Set<string> => {
    const dates = datesByGoal.get(goalId) ?? new Set<string>();
    datesByGoal.set(goalId, dates);
    return dates;
  };
  for (const check of checks) datesOf(check.goal_node_id).add(check.check_date);

  // Newest first, so the first change of today to a date decides last: a date
  // checked then was not checked before, and the other way round.
  const earlier: TodayLog[] = [];
  const newestFirst = [...logs].sort((a, b) => Date.parse(b.logged_at) - Date.parse(a.logged_at));
  for (const log of newestFirst) {
    if (!log.habit_date) continue;
    if (localDateOf(log.logged_at, utcOffsetMinutes) < today) earlier.push(log);
    else if (log.habit_checked) datesOf(log.goal_node_id).delete(log.habit_date);
    else datesOf(log.goal_node_id).add(log.habit_date);
  }
  // For this week the checks themselves say what is still checked.
  const monday = weekStart(today);
  for (const log of earlier) {
    if (log.habit_checked && log.habit_date! < monday) {
      datesOf(log.goal_node_id).add(log.habit_date!);
    }
  }

  const startChecks = [...datesByGoal].flatMap(([goal_node_id, dates]) =>
    [...dates].map((check_date) => ({ goal_node_id, check_date })),
  );
  // By id, so every device agrees and moving a goal on the board changes nothing.
  const goalIds = [...new Set(rules.map((rule) => rule.goal_node_id))].sort();
  const rulesOf = (goalId: string) => rules.filter((rule) => rule.goal_node_id === goalId);
  const weekdaysOf = new Map(
    goalIds.map((goalId) => {
      const rule = ruleOn(rulesOf(goalId), today);
      return [goalId, (rule?.kind === 'weekdays' && rule.weekdays) || EVERY_WEEKDAY];
    }),
  );
  const ownDays = weeklyTurns(weekdaysOf);
  const ranks = new Map<string, HabitRank>();
  for (const [goalId, day] of summarizeHabits(rules, startChecks, board, today)) {
    const starts = rulesOf(goalId).map((rule) => rule.effective_from);
    const before = [...datesOf(goalId)].filter((date) => date < today);
    // YYYY-MM-DD sorts as text.
    const since = before.sort().at(-1) ?? starts.sort()[0]!;
    const count = goalIds.length;
    ranks.set(goalId, {
      rare_weekday: weekdaysOf.get(goalId)!.length <= RARE_WEEKDAYS,
      own_day: ownDays.get(goalId) === isoWeekday(today),
      spare_days:
        day.week_target === null || day.week_days_left === null
          ? null
          : Math.max(0, day.week_days_left - (day.week_target - (day.week_done ?? 0))),
      days_unchecked: Math.min(MAX_DAYS_UNCHECKED, Math.max(0, calendarDaysBetween(since, today))),
      turn: (goalIds.indexOf(goalId) + count - (dayNumber(today) % count)) % count,
    });
  }
  return ranks;
}

const EVERY_WEEKDAY: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * One weekday (1 Monday - 7 Sunday) for every habit that is not rare, on the
 * day with the fewest turns so far among those it can be done on. The habits
 * with the least choice go first; rare ones only fill their own days.
 */
function weeklyTurns(weekdaysOf: ReadonlyMap<string, readonly number[]>): Map<string, number> {
  const load = new Map<number, number>();
  const add = (weekday: number) => load.set(weekday, (load.get(weekday) ?? 0) + 1);
  const turns = new Map<string, number>();
  for (const [goalId, weekdays] of [...weekdaysOf].sort((a, b) => a[1].length - b[1].length)) {
    if (weekdays.length <= RARE_WEEKDAYS) {
      weekdays.forEach(add);
      continue;
    }
    const least = weekdays.reduce((best, weekday) =>
      (load.get(weekday) ?? 0) < (load.get(best) ?? 0) ? weekday : best,
    );
    add(least);
    turns.set(goalId, least);
  }
  return turns;
}
