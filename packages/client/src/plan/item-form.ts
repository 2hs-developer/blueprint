import { addDays, dueFromStart, dueWithin, readPlanLine } from '@blueprint/core';
import type { PlanItem, RepeatRuleInput, TimeOfDay } from '@blueprint/shared-types';
import { TITLE_LIMITS } from '../boards/model.js';
import { START_COPY, type ItemRule } from '../start/copy.js';

// What the sheet for one item holds while it is being changed, before and
// after the plan has started (docs/screens/S-start-16).

export type Often = 'daily' | 'weekdays' | 'weekly' | 'once';

export interface ItemForm {
  title: string;
  /** Null: the words do not say how often, and nobody has answered yet. */
  often: Often | null;
  weekdays: readonly number[];
  times: number;
  time_of_day: TimeOfDay;
  due_date: string | null;
}

/** An item as a draft or a stored goal has it. */
type Stored = Omit<ItemRule, 'repeat'> & {
  title: string;
  repeat: {
    kind: RepeatRuleInput['kind'];
    weekdays?: readonly number[] | null;
    times_per_week?: number | null;
  } | null;
  ask?: boolean;
};

export const EMPTY_FORM: ItemForm = {
  title: '',
  often: null,
  weekdays: [1, 3, 5],
  times: 3,
  time_of_day: 'any',
  due_date: null,
};

export function formOf(item: Stored): ItemForm {
  const { repeat } = item;
  const form: ItemForm = {
    ...EMPTY_FORM,
    title: item.title,
    often: item.ask ? null : 'once',
    time_of_day: item.time_of_day ?? 'any',
    due_date: item.due_date ?? null,
  };
  if (!repeat) return form;
  if (repeat.kind === 'daily' || repeat.weekdays?.length === 7 || repeat.times_per_week === 7) {
    return { ...form, often: 'daily' };
  }
  return repeat.kind === 'weekdays'
    ? { ...form, often: 'weekdays', weekdays: repeat.weekdays ?? form.weekdays }
    : { ...form, often: 'weekly', times: repeat.times_per_week ?? form.times };
}

export function repeatOf(form: ItemForm): RepeatRuleInput | null {
  if (form.often === 'daily') return { kind: 'daily' };
  if (form.often === 'weekdays') {
    return form.weekdays.length === 7
      ? { kind: 'daily' }
      : { kind: 'weekdays', weekdays: [...form.weekdays].sort((a, b) => a - b) };
  }
  if (form.often === 'weekly') return { kind: 'weekly_count', times_per_week: form.times };
  return null;
}

/** The item of a draft with the form's answers; a date only for something done once. */
export function itemOf<T extends PlanItem>(item: T, form: ItemForm): T {
  const title = form.title.trim();
  return {
    ...item,
    title: title === '' ? item.title : title,
    repeat: repeatOf(form),
    time_of_day: form.time_of_day,
    due_date: form.due_date,
    ask: form.often === null,
  };
}

/** A title typed for a new item fills in how often, until that was answered by hand. */
export function formFromTitle(form: ItemForm, title: string): ItemForm {
  const read = readPlanLine(title);
  const { often, weekdays, times } = formOf({ ...read, title });
  return { ...form, title, often, weekdays, times, time_of_day: read.time_of_day };
}

/** `before`: the name as it was. A longer one from the AI may stay, or get shorter. */
export function titleErrorOf(title: string, before: string): string | null {
  const { length } = title.trim();
  if (length === 0) return START_COPY.edit.nameEmpty;
  return length > TITLE_LIMITS.action && length > before.length ? START_COPY.edit.nameLong : null;
}

/** One day on or off. The last one stays: null then says so. */
export function withWeekday(days: readonly number[], day: number): readonly number[] | null {
  const next = days.includes(day) ? days.filter((one) => one !== day) : [...days, day];
  return next.length === 0 ? null : next;
}

/** A month from the start, or the end of the plan when that is sooner. */
export const firstDueDate = (startDay: string, endDay: string): string =>
  dueWithin(addDays(startDay, 30), endDay)!;

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Month and day as they were picked: a day the month does not have is its last one. */
export function dateOf(year: number, month: number, day: number): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${year}-${two(month)}-${two(Math.min(day, daysInMonth(year, month)))}`;
}

export const partsOf = (date: string) => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return { year, month, day };
};

/** A picked date: never before the start (then next year) and never after the end. */
export function pickedDue(month: number, day: number, startDay: string, endDay: string): string {
  const picked = dateOf(partsOf(startDay).year, month, day);
  return dueWithin(dueFromStart(picked, startDay), endDay)!;
}

export type ItemChange =
  | { kind: 'title'; title: string }
  | { kind: 'due'; due_date: string | null }
  | { kind: 'repeat'; rule: RepeatRuleInput | null }
  | { kind: 'time'; time_of_day: TimeOfDay };

/** What was really changed, so that looking at an item writes nothing. */
export function changesOf(before: ItemForm, after: ItemForm): ItemChange[] {
  const changes: ItemChange[] = [];
  const title = after.title.trim();
  if (title !== before.title.trim()) changes.push({ kind: 'title', title });
  const [was, rule] = [repeatOf(before), repeatOf(after)];
  if (JSON.stringify(was) !== JSON.stringify(rule)) changes.push({ kind: 'repeat', rule });
  const due_date = rule ? null : after.due_date;
  if (due_date !== before.due_date) changes.push({ kind: 'due', due_date });
  if (after.time_of_day !== before.time_of_day) {
    changes.push({ kind: 'time', time_of_day: after.time_of_day });
  }
  return changes;
}
