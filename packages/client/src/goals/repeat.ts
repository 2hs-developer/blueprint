import { repeatFromTitle, ruleOn } from '@blueprint/core';
import type { GoalRepeatRule, RepeatRuleInput } from '@blueprint/shared-types';
import { COPY } from '../copy.js';

export const REPEAT_OPTIONS = [
  ['none', '반복 안 함'],
  ['daily', '매일'],
  ['weekdays', '요일 지정'],
  ['weekly_count', '주 몇 회'],
] as const;

export type RepeatKind = (typeof REPEAT_OPTIONS)[number][0];

/** ISO weekday, short name, full name. */
export const WEEKDAYS = [
  [1, '월', '월요일'],
  [2, '화', '화요일'],
  [3, '수', '수요일'],
  [4, '목', '목요일'],
  [5, '금', '금요일'],
  [6, '토', '토요일'],
  [7, '일', '일요일'],
] as const;

export const TIMES_PER_WEEK = [1, 2, 3, 4, 5, 6, 7] as const;

/** What the repeat form holds while it is being filled in. */
export interface RepeatForm {
  kind: RepeatKind;
  weekdays: readonly number[];
  times: number;
}

/** The rule a goal has today, among all rule versions of its board. */
export function currentRule(
  rules: readonly GoalRepeatRule[],
  goalId: string,
  today: string,
): GoalRepeatRule | null {
  const own = rules.filter((rule) => rule.goal_node_id === goalId);
  // A rule that starts later is still the goal's rule.
  return (ruleOn(own, today) as GoalRepeatRule | null) ?? own[0] ?? null;
}

export function repeatFormOf(rule: GoalRepeatRule | null): RepeatForm {
  return {
    kind: rule?.kind ?? 'none',
    weekdays: rule?.weekdays ?? [],
    times: rule?.times_per_week ?? 3,
  };
}

/** "매일", "월·수·금", "주 3회" or "없음". */
export function repeatLabel(
  rule: Pick<GoalRepeatRule, 'kind' | 'weekdays' | 'times_per_week'> | null,
): string {
  if (!rule) return COPY.goal.none;
  if (rule.kind === 'daily') return '매일';
  if (rule.kind === 'weekly_count') return `주 ${rule.times_per_week ?? 1}회`;
  return WEEKDAYS.filter(([day]) => rule.weekdays?.includes(day))
    .map(([, short]) => short)
    .join('·');
}

/** A repeat to offer for a goal typed by hand. */
export interface RepeatSuggestion {
  /** For `HabitsApi.setRepeat` when the person agrees. */
  rule: RepeatRuleInput;
  /** "매일 반복으로 해 둘까요?" */
  question: string;
}

/**
 * What to ask after a goal was written by hand, or null when its title does
 * not clearly say how often. Same rule as for drafts; nothing is saved here.
 */
export function suggestRepeat(title: string): RepeatSuggestion | null {
  const rule = repeatFromTitle(title);
  if (!rule) return null;
  const label = repeatLabel({ weekdays: null, times_per_week: null, ...rule });
  return { rule, question: COPY.repeat.suggest(label) };
}

/** The rule to send, `null` to stop repeating, or why the form is not ready. */
export function ruleFromForm(
  form: RepeatForm,
): { ok: true; rule: RepeatRuleInput | null } | { ok: false; error: string } {
  switch (form.kind) {
    case 'none':
      return { ok: true, rule: null };
    case 'daily':
      return { ok: true, rule: { kind: 'daily' } };
    case 'weekly_count':
      return { ok: true, rule: { kind: 'weekly_count', times_per_week: form.times } };
    case 'weekdays':
      return form.weekdays.length === 0
        ? { ok: false, error: COPY.repeat.pickDay }
        : {
            ok: true,
            rule: { kind: 'weekdays', weekdays: [...form.weekdays].sort((a, b) => a - b) },
          };
  }
}

/**
 * What saving the form does to the progress, in plain words; null when
 * nothing changes. A typed-in percentage is replaced by the checks, so that
 * is said before saving, not after.
 */
export function repeatNotice(
  form: RepeatForm,
  before: { repeats: boolean; progress_pct: number },
): string | null {
  if (form.kind === 'none') return before.repeats ? COPY.repeat.clears : null;
  if (before.repeats) return null;
  return before.progress_pct > 0 ? COPY.repeat.replaces(before.progress_pct) : COPY.repeat.explains;
}
