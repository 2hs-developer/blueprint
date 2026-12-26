import { readPlanLine, repeatFromTitle, titleWithoutRepeat } from '@blueprint/core';
import {
  DateOnlySchema,
  GOAL_CHILD_SLOT_COUNT,
  PlanDraftAnswerSchema,
  STARTER_COUNT,
  type PlanDraft,
  type PlanItem,
  type RepeatRuleInput,
  type TimeOfDay,
} from '@blueprint/shared-types';
import { acceptItem, chooseStarters, repairTitle, tidyAreas } from './plan-rules.ts';

// Reads the short format that plan-prompt.ts asks for. An item is one string,
// "when|title" ("매일 아침|물 한 잔"), because 64 objects would take the model
// about twice as long to write.

const MAX_TITLE_LENGTH = 200;
const EMOJI =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{20E3}]\u{200D}?/gu;
// "1. ", "2) ", "- ": the space keeps "1.5km 걷기" intact.
const LIST_MARKER = /^(?:(?:\d{1,2}[.)]|[-*•·])\s+|[①-⑳]\s*)+/u;
const FINAL_PUNCTUATION = /[\s.,;:!?~…。]+$/u;

function clean(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(EMOJI, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LIST_MARKER, '')
    .slice(0, MAX_TITLE_LENGTH)
    .replace(FINAL_PUNCTUATION, '');
}

const squash = (title: string) => title.replace(/\s/g, '').toLowerCase();

const DAYS = '월화수목금토일';
const DATE = /\d{4}-\d{2}-\d{2}/;

interface When {
  /** Undefined: it does not say. Null: once. */
  repeat: RepeatRuleInput | null | undefined;
  time_of_day: TimeOfDay;
  date: string | null;
}

/** Reads "매일 아침", "주3", "매주 3회", "월수금 저녁", "한번 2027-03-31". */
export function readWhen(text: string): When {
  const when: When = { repeat: undefined, time_of_day: 'any', date: null };
  const words = text
    .replace(/(?:매\s?)?주\s?([1-7])\s?[회번]?(?=[\s,|]|$)/g, ' $1/주 ')
    .split(/[\s,|]+/);
  for (const word of words) {
    const times = /^([1-7])\/주$/.exec(word);
    const days = word.replaceAll('요일', '').replace(/[·/]/g, '');
    if (/^(?:아침|오전|새벽)$/.test(word)) when.time_of_day = 'morning';
    else if (/^(?:저녁|밤)$/.test(word)) when.time_of_day = 'evening';
    else if (word === '매일' || times?.[1] === '7') when.repeat = { kind: 'daily' };
    else if (times) when.repeat = { kind: 'weekly_count', times_per_week: Number(times[1]) };
    // As in `repeatFromTitle`: one of the two days is all of it.
    else if (word === '주말' || word === '매주') {
      when.repeat ??= { kind: 'weekly_count', times_per_week: 1 };
    } else if (word === '평일') when.repeat = { kind: 'weekdays', weekdays: [1, 2, 3, 4, 5] };
    else if (word === '한번') when.repeat = null;
    else if (DATE.test(word)) {
      when.date = DATE.exec(word)![0];
      when.repeat ??= null;
    } else if (days && [...days].every((day) => DAYS.includes(day))) {
      const weekdays = [...new Set([...days].map((day) => DAYS.indexOf(day) + 1))].sort();
      when.repeat = weekdays.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', weekdays };
    }
  }
  return when;
}

function readItem(value: unknown, id: string, startDay: string): PlanItem | null {
  if (typeof value !== 'string') return null;
  const cut = value.lastIndexOf('|');
  const full = clean(value.slice(cut + 1));
  if (!full) return null;
  const when = readWhen(cut < 0 ? '' : value.slice(0, cut));
  const line = readPlanLine(full);
  // What the name itself says is what the person will read, so it wins over
  // "once" and over nothing (D-50), and over another time of day.
  const repeat = when.repeat ?? line.repeat;
  const stated = repeatFromTitle(full);
  const sameAsName = stated !== null && JSON.stringify(stated) === JSON.stringify(repeat);
  const due =
    repeat === null && when.date && when.date >= startDay
      ? (DateOnlySchema.safeParse(when.date).data ?? null)
      : null;
  return {
    id,
    // The screen writes how often under the name.
    title: sameAsName ? titleWithoutRepeat(full, stated) : full,
    repeat,
    time_of_day: line.time_of_day === 'any' ? when.time_of_day : line.time_of_day,
    due_date: due,
    ask: when.repeat === undefined && line.ask,
  };
}

/** Words that can name an end. Without any, an end in the answer is made up. */
const NAMES_AN_END =
  /\d|[한두세네]\s?달|월|까지|전에|안에|동안|봄|여름|가을|겨울|반기|분기|방학|학기|수능|크리스마스|추석|설날/;

function readEnd(value: unknown, startDay: string, line: string): string | null {
  const end = DateOnlySchema.safeParse(value).data;
  // The end of the year is what a plan gets anyway: the model copied it.
  if (!end || end.endsWith('-12-31')) return null;
  return end >= startDay && NAMES_AN_END.test(line) ? end : null;
}

/**
 * Models sometimes forget to close one area or to open the next; that alone
 * should not cost the person the plan. Repaired first, because an area without
 * its braces can still be valid JSON that keeps only the last of them.
 */
function readJson(raw: string): Record<string, unknown> | null {
  const text = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  const repaired = text.replace(/\]\s*\}?\s*,\s*\{?\s*"name"\s*:/g, ']},{"name":');
  for (const candidate of [repaired, text]) {
    try {
      const data: unknown = JSON.parse(candidate);
      if (typeof data === 'object' && data !== null) return data as Record<string, unknown>;
    } catch {
      // Try the repaired text, then give up.
    }
  }
  return null;
}

/** What an answer comes to. `care`: the words need a person, not a plan. */
export type PlanReading = { result: 'unclear' | 'care' } | { result: 'plan'; draft: PlanDraft };

/**
 * Reads the model's answer. Null when it is no use: unreadable, or fewer items
 * than there are to start with. Blank and repeated names are dropped, extra ones cut.
 */
export function readPlanAnswer(
  raw: string,
  asked: { line: string; start_day: string },
): PlanReading | null {
  const data = readJson(raw);
  if (!data) return null;
  if (data.care === true) return { result: 'care' };
  if (data.unclear === true) return { result: 'unclear' };

  const seenAreas = new Set<string>();
  const seenItems = new Set<string>();
  const isNew = (seen: Set<string>, title: string) => {
    const key = squash(title);
    return !seen.has(key) && seen.add(key) !== undefined;
  };
  const all = (Array.isArray(data.areas) ? data.areas : [])
    .map((value: unknown, a) => {
      const { name, items } = (value ?? {}) as { name?: unknown; items?: unknown };
      const title = clean(name);
      if (!title || !isNew(seenAreas, title)) return null;
      const read = (Array.isArray(items) ? items : [])
        .map((item: unknown, i) => readItem(item, `a${a + 1}-${i + 1}`, asked.start_day))
        .map((item) => item && acceptItem(item, asked))
        .filter((item): item is PlanItem => item !== null && isNew(seenItems, item.title));
      return read.length > 0 ? { title, items: read } : null;
    })
    .filter((area): area is { title: string; items: PlanItem[] } => area !== null)
    .slice(0, GOAL_CHILD_SLOT_COUNT);

  const suggested = (Array.isArray(data.first) ? data.first : []).flatMap((value: unknown) => {
    // It may repeat the whole item, "매일 아침|물 한 잔".
    const named = readItem(value, '', asked.start_day);
    const title = named && squash(repairTitle(named.title));
    const item = all.flatMap((area) => area.items).find((one) => squash(one.title) === title);
    return item ? [item.id] : [];
  });
  const areas = tidyAreas(all, new Set(suggested));
  const ids = areas.flatMap((area) => area.items.map((item) => item.id));
  if (ids.length < STARTER_COUNT) return null;
  const answer = PlanDraftAnswerSchema.safeParse({
    unclear: false,
    draft: {
      wish: clean(data.wish),
      end_day: readEnd(data.end, asked.start_day, asked.line),
      areas,
    },
  });
  if (!answer.success || answer.data.unclear) return null;
  return {
    result: 'plan',
    draft: chooseStarters(answer.data.draft, [...new Set(suggested)], asked),
  };
}
