import type { HandItem } from '@blueprint/core';

// Whose words are on this device, and whether they became a plan already.
// Nothing here is about a phone.

/** What was left here by an earlier visit, and which of it is still in the fields. */
export interface Left {
  /** The address it was typed for; null when nobody had given one. */
  email: string | null;
  line: boolean;
  hand: boolean;
}

export const NOTHING_LEFT: Left = { email: null, line: false, hand: false };

/** After typing: a field that was emptied holds nothing of theirs any more. */
export function leftAfter(left: Left, now: { line?: string; hand?: string }): Left {
  const line = left.line && now.line?.trim() !== '';
  const hand = left.hand && now.hand?.trim() !== '';
  return line || hand ? { ...left, line, hand } : NOTHING_LEFT;
}

/**
 * Whether the words belong to whoever signs in with `address`. Words typed for
 * one account stay with it, also when somebody changed them here since.
 */
export const isTheirs = (left: Left, typedHere: boolean, address: string): boolean =>
  left.email === null
    ? typedHere
    : left.email.trim().toLowerCase() === address.trim().toLowerCase();

/** A line in the text field while the shown plan was made from another one. */
export const redoLineOf = (kept: string | null, made: string | null, shown: string): string =>
  kept ?? made ?? shown;

interface MadePlan {
  id: string;
  /** When it was made. */
  created_at: string;
  titles: readonly string[];
}

/** Clocks of a phone and a server differ a little. */
const CLOCKS_MS = 10 * 60 * 1000;

export const madeSince = (created_at: string, savedAt: string): boolean =>
  Date.parse(created_at) >= Date.parse(savedAt) - CLOCKS_MS;

/**
 * The plan these lines became, when the answer to "start" was lost: made after
 * they were last changed, with every one of them in it.
 */
export function madeFromHand(
  items: readonly Pick<HandItem, 'title'>[],
  savedAt: string,
  plans: readonly MadePlan[],
): string | null {
  if (items.length === 0) return null;
  const found = plans.find(
    ({ created_at, titles }) =>
      madeSince(created_at, savedAt) && items.every(({ title }) => titles.includes(title)),
  );
  return found?.id ?? null;
}
