import type { TimeOfDay } from '@blueprint/shared-types';
import { dayNumber } from '../habits/dates.js';

/** What the order of today's list depends on. */
export interface TodayItem {
  /** Null for something done once. */
  repeat: { kind: string } | null;
  time_of_day?: TimeOfDay;
  due_date: string | null;
}

export type TodayGroup = 'due_soon' | 'morning' | 'any' | 'evening';
const GROUPS: readonly TodayGroup[] = ['due_soon', 'morning', 'any', 'evening'];
const DUE_SOON_DAYS = 2;
/** Above this many items the list gets headings. */
const GROUP_ABOVE = 9;

export function todayGroup(item: TodayItem, day: string): TodayGroup {
  if (!item.repeat && item.due_date) {
    if (dayNumber(item.due_date) - dayNumber(day) <= DUE_SOON_DAYS) return 'due_soon';
  }
  return item.time_of_day ?? 'any';
}

/**
 * Today's list in the order of the day: what is due within two days, then
 * morning, any time, evening; daily things first in each. `grouped` says
 * whether to show the groups' headings; empty groups are left out.
 */
export function orderTodayItems<T extends TodayItem>(
  items: readonly T[],
  day: string,
): { grouped: boolean; groups: { group: TodayGroup; items: T[] }[] } {
  const daily = (item: T) => (item.repeat?.kind === 'daily' ? 0 : 1);
  const groups = GROUPS.map((group) => ({
    group,
    items: items
      .filter((item) => todayGroup(item, day) === group)
      .sort((a, b) => daily(a) - daily(b)),
  })).filter((entry) => entry.items.length > 0);
  return { grouped: items.length > GROUP_ABOVE, groups };
}
