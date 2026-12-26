import {
  PLAN_ITEM_MAX,
  STARTER_COUNT,
  type PlanDraft,
  type PlanItem,
  type RepeatRuleInput,
  type TimeOfDay,
} from '@blueprint/shared-types';
import { repeatFromTitle, titleWithoutRepeat } from '../habits/title.js';
import { HAND_ID_PREFIX, inAreas } from './draft.js';

// Plans written by hand or pasted from elsewhere: a line is an item. What a
// line does not say clearly is asked, never guessed (D-50).

/** "- ", "1. ", "[x] ", "① " and the like at the start of a pasted line. */
const LIST_MARK = /^(?:[-–—•·*□☐○●✓]|\[[ xX]?\]|\d+[.)]|[①-⑳])(?:\s+|$)/;

/** Up to this many items, all are picked to start with. */
const PICK_ALL_UP_TO = 5;

type LineReading = Pick<PlanItem, 'title' | 'repeat' | 'time_of_day' | 'ask'>;

function timeFromTitle(title: string): TimeOfDay {
  if (/아침/.test(title)) return 'morning';
  return /저녁|밤|자기 전/.test(title) ? 'evening' : 'any';
}

/** Seven days a week is every day, however it was said. */
function simplest(rule: RepeatRuleInput): RepeatRuleInput {
  const everyDay =
    (rule.kind === 'weekly_count' && rule.times_per_week === 7) ||
    (rule.kind === 'weekdays' && rule.weekdays.length === 7);
  return everyDay ? { kind: 'daily' } : rule;
}

/** Reads one line: name, how often, when. `ask` when it does not say how often. */
export function readPlanLine(line: string): LineReading {
  const stated = repeatFromTitle(line);
  const repeat = stated && simplest(stated);
  return {
    title: stated ? titleWithoutRepeat(line, stated) : line,
    repeat,
    time_of_day: timeFromTitle(line),
    ask: repeat === null,
  };
}

/** The lines of a text without list marks and blank lines. */
export function planLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(LIST_MARK, '').trim())
    .filter((line) => line !== '');
}

/** An item read from a line, with what the person set on it by hand. */
export interface HandItem extends PlanItem {
  /** The line as written. */
  source: string;
  /** The person changed the repeat, the time or the date. */
  edited?: boolean;
}

/**
 * Reads the text again after a change. A line that did not change keeps its
 * id and settings. A corrected line keeps them too, unless its own words now
 * say something else about how often.
 */
export function readPlanLines(text: string, before: readonly HandItem[] = []): HandItem[] {
  const lines = planLines(text);
  const unused = [...before];
  const kept = lines.map((line) => {
    const index = unused.findIndex((item) => item.source === line);
    return index < 0 ? null : unused.splice(index, 1)[0]!;
  });
  let next = 1 + Math.max(0, ...before.map((item) => Number(item.id.slice(1)) || 0));
  return lines.map((source, index) => {
    const same = kept[index];
    if (same) return same;
    const item: HandItem = {
      ...readPlanLine(source),
      due_date: null,
      id: `${HAND_ID_PREFIX}${next++}`,
      source,
    };
    const old = before.length === lines.length ? before[index] : undefined;
    if (!old?.edited || !unused.includes(old)) return item;
    if (JSON.stringify(readPlanLine(old.source).repeat) !== JSON.stringify(item.repeat))
      return item;
    const { id, repeat, time_of_day, due_date } = old;
    return { ...item, id, repeat, time_of_day, due_date, ask: false, edited: true };
  });
}

/** Lines beyond what a plan holds. They stay in the text; say how many. */
export const linesOver = (items: readonly unknown[]): number =>
  Math.max(0, items.length - PLAN_ITEM_MAX);

/** The picks a list written by hand begins with: all of a short one, else three. */
export function firstPicks(items: readonly PlanItem[]): string[] {
  const picked = items.length <= PICK_ALL_UP_TO ? items : items.slice(0, STARTER_COUNT);
  return picked.map((item) => item.id);
}

/** A plan of its own from lines written by hand. At most `PLAN_ITEM_MAX` items. */
export function draftFromLines(
  items: readonly HandItem[],
  areaTitle: (n: number) => string,
  wish = '',
): PlanDraft {
  const plain = items.map(({ id, title, repeat, time_of_day, due_date, ask }): PlanItem => ({
    id,
    title,
    repeat,
    time_of_day,
    due_date,
    ask,
  }));
  return { wish, end_day: null, areas: inAreas(plain, areaTitle), starters: [] };
}

/**
 * Turns one long text into lines for writing by hand ("그대로 옮기기"): at its
 * line breaks, else after sentences and commas. Nothing is dropped but repeats.
 */
export function splitPlanText(text: string): string[] {
  const trimmed = text.trim();
  // A dot or comma inside a number ("1.5km", "10,000보") is not an end.
  const parts = /\n/.test(trimmed) ? trimmed.split(/\r?\n/) : trimmed.split(/[.!?。,](?=\s|$)/);
  return [...new Set(parts.map((part) => part.trim()).filter((part) => part !== ''))];
}
