import { addDays } from '../habits/dates.js';

// The day boundary and the start day (1-start.md 2-6, 4-5).

/** A day lasts until 4 a.m.: a check at 1 a.m. belongs to the evening before. */
export const DAY_STARTS_AT_HOUR = 4;
/** From this hour on a new plan starts tomorrow. */
export const EVENING_STARTS_AT_HOUR = 18;
/** From this month on a new plan runs to the end of next year. */
const NEXT_YEAR_FROM_MONTH = 11;

/** The person's own clock: calendar date and hour (0-23). Read it at the edge. */
export interface LocalClock {
  date: string;
  hour: number;
}

/** The date that checks and today's list belong to. */
export function dayOf({ date, hour }: LocalClock): string {
  return hour < DAY_STARTS_AT_HOUR ? addDays(date, -1) : date;
}

/**
 * `dayOf` for one plan. A plan made after midnight starts on that same
 * calendar date, so once the calendar has reached its start day a check
 * counts for the start day, also before 4 a.m.
 */
export function dayOfPlan(clock: LocalClock, periodStart: string | null | undefined): string {
  const day = dayOf(clock);
  return periodStart && day < periodStart && clock.date >= periodStart ? periodStart : day;
}

/**
 * When a plan starts:
 * - `today`     from 4 a.m. to 6 p.m.
 * - `tomorrow`  in the evening
 * - `after_sleep`  after midnight: the same calendar date
 * - `january`   1 January, chosen by the person
 */
export type StartWord = 'today' | 'tomorrow' | 'after_sleep' | 'january';

export interface StartChoice {
  word: StartWord;
  start_day: string;
  end_day: string;
}

/** The start and the end a new plan gets, unless its text names an end. */
export function startChoice(clock: LocalClock, wantedEnd: string | null = null): StartChoice {
  const { date, hour } = clock;
  const word: StartWord =
    hour < DAY_STARTS_AT_HOUR
      ? 'after_sleep'
      : hour < EVENING_STARTS_AT_HOUR
        ? 'today'
        : 'tomorrow';
  const start_day = word === 'tomorrow' ? addDays(date, 1) : date;
  const year = Number(date.slice(0, 4));
  const lastDay = `${Number(date.slice(5, 7)) >= NEXT_YEAR_FROM_MONTH ? year + 1 : year}-12-31`;
  const end_day = wantedEnd !== null && wantedEnd >= start_day ? wantedEnd : lastDay;
  return { word, start_day, end_day };
}

/**
 * The same choice from 1 January, or null when that is not offered: only in
 * November and December. An end before 1 January moves to that day.
 */
export function startInJanuary(choice: StartChoice, clock: LocalClock): StartChoice | null {
  if (Number(clock.date.slice(5, 7)) < NEXT_YEAR_FROM_MONTH) return null;
  const start_day = `${Number(clock.date.slice(0, 4)) + 1}-01-01`;
  const end_day = choice.end_day < start_day ? start_day : choice.end_day;
  return { word: 'january', start_day, end_day };
}
