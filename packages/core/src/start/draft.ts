import {
  GOAL_CHILD_SLOT_COUNT,
  type BoardDraft,
  type GoalNode,
  type PlanDraft,
  type PlanFormat,
  type PlanItem,
  type StartPlanInput,
} from '@blueprint/shared-types';
import { addDays, dayNumber, isoWeekday } from '../habits/dates.js';

/** The items of a draft in board order, each with the name of its area. */
export function planItems(draft: PlanDraft): (PlanItem & { area: string })[] {
  return draft.areas.flatMap((area) => area.items.map((item) => ({ ...item, area: area.title })));
}

/** The date to show and save: never after the end of the plan. */
export function dueWithin(wanted: string | null, endDay: string): string | null {
  return wanted !== null && wanted > endDay ? endDay : wanted;
}

/** A due date picked before the plan starts means the same day next year. */
export function dueFromStart(picked: string, startDay: string): string {
  if (picked >= startDay) return picked;
  const next = `${Number(picked.slice(0, 4)) + 1}${picked.slice(4)}`;
  // 29 February has no such day next year.
  return next.endsWith('-02-29') ? next.replace('-02-29', '-02-28') : next;
}

/** Moves every wanted due date along when the start day moves. */
export function moveDueDates(draft: PlanDraft, from: string, to: string): PlanDraft {
  const days = dayNumber(to) - dayNumber(from);
  return {
    ...draft,
    areas: draft.areas.map((area) => ({
      ...area,
      items: area.items.map((item) =>
        item.due_date === null ? item : { ...item, due_date: addDays(item.due_date, days) },
      ),
    })),
  };
}

/** Whether an item is one for this date. Only chosen weekdays leave dates out. */
export function isForDate(item: Pick<PlanItem, 'repeat'>, date: string): boolean {
  return item.repeat?.kind !== 'weekdays' || item.repeat.weekdays.includes(isoWeekday(date));
}

export interface StartDaySummary {
  /** First date with something to do; later than the start: it is a day off. */
  first_day: string;
  rest_first: boolean;
  /** Picked items for the start day itself. */
  due_count: number;
  /** `many` above 5, `too_many` from 20 on: say that it may be less. */
  load: 'fine' | 'many' | 'too_many';
}

/** What the start screen says about the first day, as data. */
export function summarizeStartDay(
  picked: readonly Pick<PlanItem, 'repeat'>[],
  startDay: string,
): StartDaySummary {
  const due_count = picked.filter((item) => isForDate(item, startDay)).length;
  const week = Array.from({ length: 7 }, (_, index) => addDays(startDay, index));
  const first_day = week.find((date) => picked.some((item) => isForDate(item, date))) ?? startDay;
  return {
    first_day,
    rest_first: first_day > startDay,
    due_count,
    load: due_count >= 20 ? 'too_many' : due_count > 5 ? 'many' : 'fine',
  };
}

/** Number of items in each area and in all (before the start; after it, percents). */
export function countPlan(draft: PlanDraft): {
  areas: { title: string; count: number }[];
  total: number;
} {
  const areas = draft.areas.map(({ title, items }) => ({ title, count: items.length }));
  return { areas, total: areas.reduce((sum, area) => sum + area.count, 0) };
}

/** Names only, for `goalsFromDraft` and the three plan formats. */
export function boardDraftOf(draft: PlanDraft, title: string): BoardDraft {
  return {
    core_goal: draft.wish || title,
    sub_goals: draft.areas.map((area) => ({
      title: area.title,
      actions: area.items.map((item) => item.title),
    })),
  };
}

/**
 * How many areas `start_plan` takes today. Becomes `PLAN_AREA_MAX` in the
 * release after 20261226001200 is on the server, not before: a plan with more
 * areas is refused until then.
 */
export const STARTABLE_AREAS = GOAL_CHILD_SLOT_COUNT;

/**
 * Adds items written by hand to an AI plan, in areas of their own named by
 * `areaTitle(1)`, `areaTitle(2)`. Items added before are replaced. Returns
 * null, changing nothing, when they do not fit into `maxAreas`: leave out
 * "add to the AI plan" then.
 */
export function addHandItems(
  draft: PlanDraft,
  items: readonly PlanItem[],
  areaTitle: (n: number) => string,
  maxAreas: number = STARTABLE_AREAS,
): PlanDraft | null {
  const areas = draft.areas
    .map((area) => ({ ...area, items: area.items.filter((item) => !isHandItem(item)) }))
    .filter((area, index) => area.items.length > 0 || draft.areas[index]!.items.length === 0);
  const added = inAreas(items, areaTitle);
  if (areas.length + added.length > maxAreas) return null;
  return { ...draft, areas: [...areas, ...added] };
}

/** Ids of items written by hand start with this. */
export const HAND_ID_PREFIX = 'h';
export const isHandItem = (item: Pick<PlanItem, 'id'>): boolean =>
  item.id.startsWith(HAND_ID_PREFIX);

/** Areas of eight, in the order given. */
export function inAreas(
  items: readonly PlanItem[],
  areaTitle: (n: number) => string,
): PlanDraft['areas'] {
  const count = Math.ceil(items.length / GOAL_CHILD_SLOT_COUNT);
  return Array.from({ length: count }, (_, n) => ({
    title: areaTitle(n + 1),
    items: items.slice(n * GOAL_CHILD_SLOT_COUNT, (n + 1) * GOAL_CHILD_SLOT_COUNT),
  }));
}

export interface StartPlanOptions {
  draft: PlanDraft;
  picks: Iterable<string>;
  title: string;
  /** The person's own words; null for a plan without any. */
  line: string | null;
  view_type: PlanFormat;
  start_day: string;
  end_day: string;
}

/** `p_plan` for `start_plan`. An item without a known repeat is done once. */
export function startPlanInput(options: StartPlanOptions): StartPlanInput {
  const { draft, title, line, view_type, start_day, end_day } = options;
  const picked = new Set(options.picks);
  return {
    title,
    wish: draft.wish,
    line,
    view_type,
    start_day,
    end_day,
    areas: draft.areas.map((area) => ({
      title: area.title,
      ...(area.items.length > 0 ? { by_hand: area.items.every(isHandItem) } : {}),
      items: area.items.map((item) => ({
        title: item.title,
        repeat: item.repeat,
        time_of_day: item.time_of_day,
        due_date: item.repeat ? null : dueWithin(item.due_date, end_day),
        doing: picked.has(item.id),
      })),
    })),
  };
}

/**
 * Where an action goal stands: being done, waiting, or done. Null: nobody
 * chose on this plan (made before stages), so it is shown as before; on a plan
 * where others have a stage it was just written, so treat it as being done. There is
 * no paused state: a stopped item waits, and keeps its recorded days.
 */
export function itemState(
  goal: Pick<GoalNode, 'status' | 'stage'>,
): 'doing' | 'later' | 'done' | null {
  return goal.status === 'done' ? 'done' : (goal.stage ?? null);
}
