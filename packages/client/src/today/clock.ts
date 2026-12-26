import { DAY_STARTS_AT_HOUR, localDateOf } from '@blueprint/core';

/**
 * The moment the home is computed for. Always passed in, so the list can be
 * tested and both clients agree on what "today" is.
 */
export interface TodayClock {
  /** The current instant, ISO 8601. */
  now: string;
  /** The date today's list and checks belong to, YYYY-MM-DD. A day lasts until 4 a.m. */
  today: string;
  /** Local time minus UTC in minutes: 540 for Korea. For showing times. */
  utcOffsetMinutes: number;
  /**
   * The offset that puts an instant on the day it belongs to: four hours less.
   * Left out: a day ends at midnight.
   */
  dayOffsetMinutes?: number;
}

export type DayClock = Pick<TodayClock, 'today' | 'utcOffsetMinutes' | 'dayOffsetMinutes'> &
  Partial<Pick<TodayClock, 'now'>>;

export const dayOffsetOf = (clock: DayClock): number =>
  clock.dayOffsetMinutes ?? clock.utcOffsetMinutes;

/** The clock of this device. The only place that reads the device time zone. */
export function deviceClock(date: Date = new Date()): TodayClock {
  const utcOffsetMinutes = -date.getTimezoneOffset();
  const dayOffsetMinutes = utcOffsetMinutes - DAY_STARTS_AT_HOUR * 60;
  const now = date.toISOString();
  return { now, today: localDateOf(now, dayOffsetMinutes), utcOffsetMinutes, dayOffsetMinutes };
}

/**
 * The clock for one plan. A plan that starts on this calendar date has begun,
 * also before 4 a.m. (`dayOfPlan` in packages/core).
 */
export function clockOfPlan<T extends DayClock>(
  clock: T,
  board: { period_start?: string | null },
): T {
  const start = board.period_start;
  if (!start || !clock.now || clock.today >= start) return clock;
  return localDateOf(clock.now, clock.utcOffsetMinutes) >= start
    ? { ...clock, today: start, dayOffsetMinutes: clock.utcOffsetMinutes }
    : clock;
}
