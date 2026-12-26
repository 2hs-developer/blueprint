import {
  addHandItems,
  countPlan,
  draftFromLines,
  firstPicks,
  isoWeekday,
  moveDueDates,
  startChoice,
  startInJanuary,
  summarizeStartDay,
  type HandItem,
  type LocalClock,
  type StartChoice,
} from '@blueprint/core';
import type { PlanDraft, PlanItem, PlanStart } from '@blueprint/shared-types';
import { START_COPY } from './copy.js';

// The plan before it starts, as the screens of the first flow need it.

export function localClock(now = new Date()): LocalClock {
  const two = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
    hour: now.getHours(),
  };
}

/** A plan that is not started yet: from the AI, or from lines written by hand. */
export interface OpenPlan {
  source: 'ai' | 'hand';
  /** Its due dates count from `counted_from`, whatever the chosen start is. */
  draft: PlanDraft;
  counted_from: string;
  picks: readonly string[];
  /** What was picked at first: from here "back to those three" goes. */
  starters: readonly string[];
  /** Null for a plan made of a list. */
  line: string | null;
  change_id: string;
}

const itemsOf = (draft: PlanDraft): PlanItem[] => draft.areas.flatMap((area) => area.items);

/** The plan of the AI, with what was picked before if that is still there. */
export function planOfRow(row: PlanStart): OpenPlan | null {
  const { draft } = row;
  if (!draft) return null;
  const ids = new Set(itemsOf(draft).map((item) => item.id));
  const starters = draft.starters.filter((id) => ids.has(id));
  const picks = row.picks.filter((id) => ids.has(id));
  return {
    source: 'ai',
    draft,
    counted_from: startChoice(localClock(new Date(row.making_since))).start_day,
    picks: picks.length > 0 ? picks : starters,
    starters,
    line: row.line,
    change_id: row.change_id,
  };
}

export const areaTitle = (n: number): string => START_COPY.manual.area(n - 1);
/** All of them in one area; a ninth line needs a second. */
const addedAreaTitle = (n: number): string =>
  n === 1 ? START_COPY.manual.addedArea : `${START_COPY.manual.addedArea} ${n}`;

export function planOfHand(
  hand: { items: readonly HandItem[]; picks: readonly string[]; change_id: string },
  line: string,
  startDay: string,
): OpenPlan {
  const ids = new Set(hand.items.map((item) => item.id));
  const picks = hand.picks.filter((id) => ids.has(id));
  const starters = firstPicks(hand.items);
  return {
    source: 'hand',
    draft: draftFromLines(hand.items, areaTitle, line.trim()),
    counted_from: startDay,
    picks: picks.length > 0 ? picks : starters,
    starters,
    line: line.trim() === '' ? null : line.trim(),
    change_id: hand.change_id,
  };
}

/** The AI's plan with the lines in it; null when the board has no room for them. */
export function withHand(plan: OpenPlan, items: readonly HandItem[]): OpenPlan | null {
  const draft = addHandItems(plan.draft, items, addedAreaTitle);
  if (!draft) return null;
  const ids = new Set(itemsOf(draft).map((item) => item.id));
  const picks = [...new Set([...plan.picks, ...firstPicks(items)])].filter((id) => ids.has(id));
  return { ...plan, draft, picks: picks.length > 0 ? picks : plan.starters };
}

export interface Period extends StartChoice {
  /** 1 January can be chosen instead of the usual start. */
  january: boolean;
}

/** From when until when; `january`: the person chose the first of January. */
export function periodOf(plan: OpenPlan, clock: LocalClock, january: boolean): Period {
  const usual = startChoice(clock, plan.draft.end_day);
  const later = startInJanuary(usual, clock);
  const offered = later !== null && usual.start_day !== later.start_day;
  return { ...(january && offered ? later : usual), january: offered };
}

/** Nothing is due before the plan starts. */
export function dueFrom(draft: PlanDraft, startDay: string): PlanDraft {
  const late = (due: string | null) => due !== null && due < startDay;
  if (!itemsOf(draft).some((item) => late(item.due_date))) return draft;
  return {
    ...draft,
    areas: draft.areas.map((area) => ({
      ...area,
      items: area.items.map((item) =>
        late(item.due_date) ? { ...item, due_date: startDay } : item,
      ),
    })),
  };
}

/**
 * With the due dates moved along with the start: also when the plan waited
 * some days (S-start-18: by as many days as the start).
 */
export const draftFrom = (plan: OpenPlan, startDay: string): PlanDraft =>
  dueFrom(
    startDay === plan.counted_from
      ? plan.draft
      : moveDueDates(plan.draft, plan.counted_from, startDay),
    startDay,
  );

/** What a change to `draftFrom` is in the plan itself. */
export const draftBack = (plan: OpenPlan, draft: PlanDraft, startDay: string): PlanDraft =>
  startDay === plan.counted_from ? draft : moveDueDates(draft, startDay, plan.counted_from);

export const samePicks = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Items in the order of the plan. */
export const pickedOf = (draft: PlanDraft, picks: readonly string[]): PlanItem[] =>
  itemsOf(draft).filter((item) => picks.includes(item.id));

/** The one line under the title about the start, and the words about a day off. */
export function startWords(plan: OpenPlan, draft: PlanDraft, period: Period, putBack: boolean) {
  const { three } = START_COPY;
  const picked = pickedOf(draft, plan.picks);
  const { rest_first, first_day, due_count } = summarizeStartDay(picked, period.start_day);
  const weekday = isoWeekday(first_day);
  const rest = rest_first ? three.restFirst(period.word, weekday) : null;
  const load = START_COPY.pick.load(period.word, due_count);
  const others = countPlan(draft).total - picked.length;
  return {
    lead: three.lead(period.word, picked.length, rest_first ? weekday : undefined),
    help: putBack
      ? three.putBack
      : (rest ??
        (plan.source === 'ai' && samePicks(plan.picks, plan.starters)
          ? three.pickedByAi
          : others > 0
            ? three.othersStay(others)
            : null)),
    /** Over the button of the longer list. */
    note: due_count >= 20 ? load : (rest ?? load),
  };
}

/** The next item of the same area that is not picked, to take the place of one. */
export function swapOf(draft: PlanDraft, picks: readonly string[], id: string): PlanItem | null {
  const area = draft.areas.find((one) => one.items.some((item) => item.id === id));
  if (!area) return null;
  const at = area.items.findIndex((item) => item.id === id);
  return (
    [...area.items.slice(at + 1), ...area.items.slice(0, at)].find(
      (item) => !picks.includes(item.id),
    ) ?? null
  );
}

export const withItem = (draft: PlanDraft, id: string, change: Partial<PlanItem>): PlanDraft => ({
  ...draft,
  areas: draft.areas.map((area) => ({
    ...area,
    items: area.items.map((one) => (one.id === id ? { ...one, ...change, id } : one)),
  })),
});

/** How many due dates lie after the end and are shown as the end. */
export const cutByEnd = (draft: PlanDraft, endDay: string): number =>
  itemsOf(draft).filter((item) => !item.repeat && item.due_date !== null && item.due_date > endDay)
    .length;

/** The words of the chips behind what was written. */
export const withChips = (line: string, chips: readonly string[]): string => {
  const text = line.trim();
  if (chips.length === 0) return text;
  return text === '' ? chips.join(', ') : `${text.replace(/[.\s]+$/, '')}. ${chips.join(', ')}`;
};
