import type { Board, GoalRepeatRule, GoalStatus } from '@blueprint/shared-types';
import { PROGRESS_MAX, PROGRESS_MIN } from '@blueprint/shared-types';
import { roundHalfUp, statusForPct } from '../progress/rules.js';
import { addDays, dateOfDayNumber, dayNumber, isoWeekday, weekStart } from './dates.js';

// Habit rules (issue #10, REQ-17, decision OD-07).
//
// A goal with a repeat rule is a habit. Its progress is not typed in; it is
//
//   occurrences done / occurrences planned, over the habit's whole period
//
// The period runs from the first rule's start date to the end of the plan.
// The value moves only when a date is checked or unchecked, never because
// time passes, so the number stored in the database stays true without a
// clock. `supabase/migrations/20261226000100_habits.sql` computes the same
// thing in SQL (app.habit_counts, app.habit_progress_pct); keep both in step.
//
// Occurrences
//   daily          every day of the period is one occurrence.
//   weekdays       every chosen weekday is one occurrence.
//   weekly_count   every week (Monday to Sunday) has N occurrences, any days;
//                  a week cut short by the period or a rule change has
//                  min(N, days available). Checks beyond N add nothing.
//
// A rule is a list of versions. Each applies from its `effective_from` until
// the next one starts, so changing the rule never rewrites earlier weeks.
//
// A habit that starts together with its plan may be checked before that day
// ("오늘 미리 해도 돼요"). Each such date is one more day of the period, planned
// and done. Dates between it and the start are not planned, so none is missed.
//
// A stopped habit has a `last_date` on its newest version. Nothing is due
// after it. When it is started again a new version follows, and the days in
// between are not planned. Until then the rest of the plan still counts, so
// stopping neither raises the percentage nor makes the goal "done".

/** The part of a `goal_repeat_rules` row that the rules need. */
export type HabitRule = Pick<
  GoalRepeatRule,
  'effective_from' | 'kind' | 'weekdays' | 'times_per_week' | 'last_date'
>;

/** First and last local date (inclusive) that count for a habit. */
export interface HabitPeriod {
  start: string;
  end: string;
  /** The habit starts with its plan: checks before `start` count too. */
  early?: boolean;
}

/** The part of a board that a habit's period needs. */
export type HabitBoard = Pick<Board, 'year' | 'period_end'> & Partial<Pick<Board, 'period_start'>>;

/** What streaks count: days for daily and weekday rules, weeks for N per week. */
export type HabitUnit = 'day' | 'week';

/** One thing to achieve: a scheduled day, or one week of an N-per-week rule. */
export interface HabitSlot {
  unit: HabitUnit;
  /** First and last date of the slot (the same date for a day slot). */
  start: string;
  end: string;
  planned: number;
  /** Checks that count, never more than `planned`. */
  done: number;
}

function sortedRules(rules: readonly HabitRule[]): HabitRule[] {
  return [...rules].sort((a, b) => dayNumber(a.effective_from) - dayNumber(b.effective_from));
}

function unitOf(rule: HabitRule): HabitUnit {
  return rule.kind === 'weekly_count' ? 'week' : 'day';
}

/**
 * The habit's period: from the first rule's start to the end of the plan
 * (`period_end`, or 31 December of the board's year). A habit started after
 * the plan ended runs to the end of the year it started in.
 * Returns null when the goal has no rule.
 */
export function habitPeriod(rules: readonly HabitRule[], board: HabitBoard): HabitPeriod | null {
  const first = sortedRules(rules)[0];
  if (!first) return null;
  const start = first.effective_from;
  const planEnd = board.period_end ?? `${board.year}-12-31`;
  const end = dayNumber(planEnd) >= dayNumber(start) ? planEnd : `${start.slice(0, 4)}-12-31`;
  return board.period_start === start ? { start, end, early: true } : { start, end };
}

/** Checked days before the start that count, in order. */
function earlyDays(period: HabitPeriod, checked: ReadonlySet<number>): number[] {
  if (!period.early) return [];
  const start = dayNumber(period.start);
  return [...checked].filter((day) => day < start).sort((a, b) => a - b);
}

/**
 * Whether a habit can be checked on a date before it starts: it starts with
 * its plan, and the plan was already made (`createdOn`, a local date).
 */
export function canCheckEarly(period: HabitPeriod, date: string, createdOn: string): boolean {
  return period.early === true && date < period.start && date >= createdOn;
}

/** The date is after the version was stopped. YYYY-MM-DD sorts as text. */
function isStopped(rule: HabitRule, date: string): boolean {
  return rule.last_date != null && date > rule.last_date;
}

/** The rule version in force on a date; null before the first one and while stopped. */
export function ruleOn(rules: readonly HabitRule[], date: string): HabitRule | null {
  const day = dayNumber(date);
  let found: HabitRule | null = null;
  for (const rule of sortedRules(rules)) {
    if (dayNumber(rule.effective_from) > day) break;
    found = rule;
  }
  return found && isStopped(found, date) ? null : found;
}

function inPeriod(period: HabitPeriod, date: string): boolean {
  const day = dayNumber(date);
  return day >= dayNumber(period.start) && day <= dayNumber(period.end);
}

function ruleSchedules(rule: HabitRule, date: string): boolean {
  if (rule.kind === 'weekdays') return (rule.weekdays ?? []).includes(isoWeekday(date));
  return true;
}

/**
 * Whether a date can be checked: inside the period and, for a weekday rule,
 * one of the chosen weekdays. Every day counts for daily and N-per-week rules.
 */
export function isScheduledOn(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  date: string,
): boolean {
  if (!inPeriod(period, date)) return false;
  const rule = ruleOn(rules, date);
  return rule !== null && ruleSchedules(rule, date);
}

interface WeekTally {
  key: string;
  slot: HabitSlot;
  days: number;
  checks: number;
  target: number;
}

/** Every occurrence of the period in date order, with what is done. */
export function habitSlots(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  checkDates: Iterable<string>,
): HabitSlot[] {
  const versions = sortedRules(rules);
  const checked = new Set<number>();
  for (const date of checkDates) checked.add(dayNumber(date));

  const slots: HabitSlot[] = [];
  // The N-per-week slot being filled, if any.
  const open: { week: WeekTally | null } = { week: null };
  const closeWeek = () => {
    const week = open.week;
    if (!week) return;
    week.slot.planned = Math.min(week.target, week.days);
    week.slot.done = Math.min(week.checks, week.slot.planned);
    open.week = null;
  };

  let index = -1;
  const last = dayNumber(period.end);
  const first = dayNumber(period.start);
  const early = earlyDays(period, checked);
  for (
    let day = early.shift() ?? first;
    day <= last;
    day = early.shift() ?? Math.max(day + 1, first)
  ) {
    const isEarly = day < first;
    if (isEarly) index = 0;
    while (index + 1 < versions.length && dayNumber(versions[index + 1]!.effective_from) <= day) {
      index += 1;
    }
    const rule = versions[index];
    if (!rule) continue;
    const date = dateOfDayNumber(day);
    const isChecked = checked.has(day);
    if (index + 1 < versions.length && isStopped(rule, date)) {
      closeWeek();
      continue;
    }

    if (rule.kind === 'weekly_count') {
      const key = `${index}:${weekStart(date)}`;
      if (open.week?.key !== key) {
        closeWeek();
        const slot: HabitSlot = { unit: 'week', start: date, end: date, planned: 0, done: 0 };
        slots.push(slot);
        open.week = { key, slot, days: 0, checks: 0, target: rule.times_per_week ?? 1 };
      }
      const week = open.week;
      week.slot.end = date;
      week.days += 1;
      if (isChecked) week.checks += 1;
      continue;
    }

    closeWeek();
    if (!isEarly && !ruleSchedules(rule, date)) continue;
    slots.push({ unit: 'day', start: date, end: date, planned: 1, done: isChecked ? 1 : 0 });
  }
  closeWeek();
  return slots;
}

/**
 * Integer progress for `done` of `planned` occurrences (0.5 rounds up).
 * One check always shows as at least 1%, and 100% means every occurrence is
 * done, so the status never says `todo` after a check or `done` too early.
 */
export function habitProgressPct(done: number, planned: number): number {
  if (planned <= 0 || done <= 0) return PROGRESS_MIN;
  if (done >= planned) return PROGRESS_MAX;
  return Math.min(
    PROGRESS_MAX - 1,
    Math.max(PROGRESS_MIN + 1, roundHalfUp((100 * done) / planned)),
  );
}

export interface HabitProgress {
  planned: number;
  done: number;
  /** What `goal_nodes.progress_pct` holds for this goal. */
  progress_pct: number;
  status: GoalStatus;
}

/**
 * Progress of a habit goal. Parents average it like any other goal's
 * `progress_pct` (PRD 4.4), so every depth stays a 0-100 number.
 */
export function habitProgress(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  checkDates: Iterable<string>,
): HabitProgress {
  let planned = 0;
  let done = 0;
  for (const slot of habitSlots(rules, period, checkDates)) {
    planned += slot.planned;
    done += slot.done;
  }
  const progress_pct = habitProgressPct(done, planned);
  return { planned, done, progress_pct, status: statusForPct(progress_pct) };
}

export interface HabitStreak {
  /** Occurrences in a row up to `today`. */
  current: number;
  /** Longest run so far, in the same unit. */
  best: number;
  unit: HabitUnit;
}

/**
 * Streaks, counted in scheduled occurrences: days for daily and weekday
 * rules (days that are not scheduled neither count nor break it), weeks that
 * met their target for N-per-week rules.
 *
 * The occurrence that is still open — today, or this week — does not break
 * the streak while it is unfinished; it counts once it is done. A run does
 * not continue across a change between day and week rules.
 */
export function habitStreak(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  checkDates: Iterable<string>,
  today: string,
): HabitStreak {
  const now = dayNumber(today);
  const ruleToday = ruleOn(rules, today) ?? sortedRules(rules)[0];
  const unit: HabitUnit = ruleToday ? unitOf(ruleToday) : 'day';
  const best: Record<HabitUnit, number> = { day: 0, week: 0 };
  let run = 0;
  let previous: HabitUnit | null = null;

  for (const slot of habitSlots(rules, period, checkDates)) {
    if (dayNumber(slot.start) > now) break;
    if (slot.unit !== previous) run = 0;
    previous = slot.unit;
    const met = slot.done >= slot.planned;
    const open = dayNumber(slot.end) >= now;
    if (met) run += 1;
    else if (!open) run = 0;
    best[slot.unit] = Math.max(best[slot.unit], run);
  }
  return { current: previous === unit ? run : 0, best: best[unit], unit };
}

/** How one date of a habit stands. */
export interface HabitDay {
  date: string;
  /** The date can be checked (see `isScheduledOn`). */
  scheduled: boolean;
  checked: boolean;
  /** N-per-week rules only: checks so far and the target for the date's week. */
  week_done: number | null;
  week_target: number | null;
  /** N-per-week rules only: days of the week the target can still use, this date included. */
  week_days_left: number | null;
  /** `week_target` is below N because the repeat began in the middle of this week. */
  week_shortened: boolean;
  /**
   * Something is still left to do on this date: it is scheduled, not checked,
   * and (for N per week) the week's target is not reached yet.
   */
  due: boolean;
}

/**
 * State of one date. "Done today" for a habit is `!habitDay(...).due`, not
 * the goal's `status`: the status only says whether the whole period is done.
 */
export function habitDay(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  checkDates: Iterable<string>,
  date: string,
): HabitDay {
  const checks = new Set(checkDates);
  const checked = checks.has(date);
  const scheduled = isScheduledOn(rules, period, date);
  const rule = ruleOn(rules, date);
  if (!scheduled || rule?.kind !== 'weekly_count') {
    return {
      date,
      scheduled,
      checked,
      week_done: null,
      week_target: null,
      week_days_left: null,
      week_shortened: false,
      due: scheduled && !checked,
    };
  }
  // The part of this week that belongs to the same rule version and period.
  const monday = weekStart(date);
  const from = Math.max(dayNumber(monday), dayNumber(rule.effective_from), dayNumber(period.start));
  let to = Math.min(dayNumber(addDays(monday, 6)), dayNumber(period.end));
  for (const other of rules) {
    const start = dayNumber(other.effective_from);
    if (start > dayNumber(date) && start <= to) to = start - 1;
  }
  if (rule.last_date != null) to = Math.min(to, dayNumber(rule.last_date));
  let weekChecks = 0;
  for (let day = from; day <= to; day += 1) {
    if (checks.has(dateOfDayNumber(day))) weekChecks += 1;
  }
  let days = to - from + 1;
  if (from === dayNumber(period.start)) {
    const early = earlyDays(period, new Set([...checks].map(dayNumber))).filter(
      (day) => day >= dayNumber(monday),
    ).length;
    weekChecks += early;
    days += early;
  }
  const week_target = Math.min(rule.times_per_week ?? 1, days);
  const week_done = Math.min(weekChecks, week_target);
  const wholeWeekTarget = Math.min(rule.times_per_week ?? 1, to - dayNumber(monday) + 1);
  return {
    date,
    scheduled,
    checked,
    week_done,
    week_target,
    week_days_left: to - dayNumber(date) + 1,
    week_shortened: from === dayNumber(period.start) && week_target < wholeWeekTarget,
    due: !checked && week_done < week_target,
  };
}

/** `habitDay` for each of the given dates, e.g. `weekDates(today)`. */
export function habitDays(
  rules: readonly HabitRule[],
  period: HabitPeriod,
  checkDates: Iterable<string>,
  dates: readonly string[],
): HabitDay[] {
  const checks = [...checkDates];
  return dates.map((date) => habitDay(rules, period, checks, date));
}
