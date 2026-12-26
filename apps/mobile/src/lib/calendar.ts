/** Days of one month in weeks from Sunday; null where another month begins. */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: count }, (_, index) => dateText(year, month, index + 1)),
  ];
  while (days.length % 7 !== 0) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

export function dateText(year: number, month: number, day: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

export interface YearMonth {
  year: number;
  month: number;
}

/** The years a deadline may have, as in the database. */
export const FIRST_YEAR = 2000;
export const LAST_YEAR = 2100;

export function yearMonthOf(date: string): YearMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** Moves by whole months; null when that leaves the years allowed. */
export function shiftMonth({ year, month }: YearMonth, by: number): YearMonth | null {
  const index = year * 12 + (month - 1) + by;
  const next = { year: Math.floor(index / 12), month: (index % 12) + 1 };
  return next.year < FIRST_YEAR || next.year > LAST_YEAR ? null : next;
}
