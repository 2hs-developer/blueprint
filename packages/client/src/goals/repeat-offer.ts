import type { GoalLevel } from '@blueprint/shared-types';
import { COPY } from '../copy.js';
import { suggestRepeat, type RepeatSuggestion } from './repeat.js';

/**
 * What to ask after a goal's title was saved, when it says how often ("매일
 * 걷기"); null when there is nothing to ask. Only goals to do are asked about,
 * never one that repeats already, and never again for the same title.
 */
export function repeatOffer(goal: {
  level: GoalLevel;
  title: string;
  /** The title before the change; absent for a new goal. */
  before?: string;
  repeats: boolean;
  progress_pct: number;
}): { rule: RepeatSuggestion['rule']; message: string } | null {
  if (goal.level !== 'action' || goal.repeats || goal.title === goal.before) return null;
  const suggestion = suggestRepeat(goal.title);
  if (!suggestion) return null;
  const { rule, question } = suggestion;
  // Checks replace a progress set by hand: said before the tap, not after.
  const message =
    goal.progress_pct > 0 ? `${question} ${COPY.repeat.replaces(goal.progress_pct)}` : question;
  return { rule, message };
}
