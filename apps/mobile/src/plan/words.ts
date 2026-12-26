import { COPY, GOAL_COLORS, itemRuleText, type Often } from '@blueprint/client';

// Small words that packages/client does not have yet.

/** In a sheet that could not save: "완료" tries again, everything else only closes. */
export const LEAVES_UNSAVED = '뒤로 가면 바꾼 것을 저장하지 않고 닫아요.';

/** How a list says that a date has passed, as in docs/design/flows/3-daily.md. */
export const isOver = (
  item: { repeat: unknown; due_date: string | null | undefined },
  day: string,
): boolean => !item.repeat && !!item.due_date && item.due_date < day;
export const overText = (due_date: string): string =>
  `${itemRuleText({ repeat: null, due_date })}였어요`;

/** A screen reader hears the colour that others see as a dot. */
export function withColor(name: string, color: string | null | undefined): string {
  if (!color) return name;
  const known = GOAL_COLORS.find(([value]) => value.toLowerCase() === color.toLowerCase());
  return known ? `${name}, ${known[1]}` : name;
}

export type ClosedBy = 'done' | 'away';
/** After one failure the back button and the background let go of the sheet. */
export const onClosing = (by: ClosedBy, failed: boolean): 'save' | 'leave' =>
  by === 'away' && failed ? 'leave' : 'save';

/** A goal that starts to repeat loses the percent it has, also a finished one. */
export const losesProgress = (
  percent: number,
  before: Often | null,
  now: Often | null,
): string | null =>
  percent > 0 && before === 'once' && now !== null && now !== 'once'
    ? COPY.repeat.replaces(percent)
    : null;
