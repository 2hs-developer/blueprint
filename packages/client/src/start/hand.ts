import { firstPicks, readPlanLines, splitPlanText, type HandItem } from '@blueprint/core';
import { PLAN_TEXT_MAX_LENGTH } from '@blueprint/shared-types';

/** Lines written by hand and what was read from them (S-start-12). */
export interface HandLines {
  text: string;
  items: HandItem[];
  /** Null until the person chose. */
  picks: string[] | null;
}

export const NO_HAND: HandLines = { text: '', items: [], picks: null };

export function writeHand(hand: HandLines, text: string): HandLines {
  const items = readPlanLines(text, hand.items);
  const ids = new Set(items.map(({ id }) => id));
  const picks = hand.picks?.filter((id) => ids.has(id)) ?? null;
  return { text, items, picks: picks?.length ? picks : null };
}

export const picksOf = (hand: Pick<HandLines, 'items' | 'picks'>): string[] =>
  hand.picks ?? firstPicks(hand.items);

/** "그대로 옮기기": the long text as lines, after what is already there. */
export function moveToHand(hand: HandLines, text: string): HandLines {
  const have = hand.text.split('\n').map((line) => line.trim());
  const more = splitPlanText(text).filter((line) => !have.includes(line));
  const before = hand.text.trim() ? [hand.text.trimEnd()] : [];
  return writeHand(hand, [...before, ...more].join('\n'));
}

/** The line that stands over a plan written by hand; a long one became the items. */
export const lineOver = (line: string): string => {
  const text = line.trim();
  return text.length > PLAN_TEXT_MAX_LENGTH ? '' : text;
};
