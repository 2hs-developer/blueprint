import { STARTER_COUNT, type PlanDraft, type PlanItem } from '@blueprint/shared-types';
import { isForDate, planItems } from './draft.js';

// Which three items to start with (1-start.md 4-4):
//   1. one is done every day and takes about five minutes
//   2. at least two can be done on the start day
//   3. from different areas; what the person named comes first
//   4. at most one costs money or needs a booking
// The AI suggests, these rules decide.

export type StarterProblem =
  'wrong_count' | 'no_quick_daily' | 'too_few_on_start_day' | 'same_area' | 'too_many_costly';

const COSTLY =
  /예약|예매|구매|구입|결제|등록|신청|가입|숙소|항공권|비행기|적금|보험|투자|(?:^|\s)사기$|검진|치과|병원/;
const HOURS = /(?:\d|한|두|세|네)\s?시간/;
const MINUTES = /(\d+)\s?분/;
const QUICK_MINUTES = 5;

/** Every day and, as far as the name says, no longer than about five minutes. */
function isQuickDaily(item: PlanItem): boolean {
  if (item.repeat?.kind !== 'daily' || HOURS.test(item.title)) return false;
  const minutes = MINUTES.exec(item.title);
  return !minutes || Number(minutes[1]) <= QUICK_MINUTES;
}

const JOSA = /^(?:을|를|이|가|은|는|도|만|과|와|에|로|으로|랑|이랑|좀)$/;

/** Whether the text names this: "여행도 가고 싶어" names "여행 가방 싸기". */
function isNamed(title: string, words: readonly string[]): boolean {
  return title.split(/\s+/).some((part) =>
    words.some((word) => {
      if (!word.startsWith(part)) return false;
      // One syllable begins many other words: only itself or with a particle.
      return part.length > 1 || word === part || JOSA.test(word.slice(part.length));
    }),
  );
}

interface Candidate {
  id: string;
  area: string;
  quickDaily: boolean;
  onStartDay: boolean;
  costly: boolean;
  /** Higher is better among choices that keep the same rules. */
  worth: number;
}

function problemsOf(items: readonly Candidate[]): StarterProblem[] {
  const problems: StarterProblem[] = [];
  if (items.length !== STARTER_COUNT) problems.push('wrong_count');
  if (!items.some((item) => item.quickDaily)) problems.push('no_quick_daily');
  if (items.filter((item) => item.onStartDay).length < 2) problems.push('too_few_on_start_day');
  if (new Set(items.map((item) => item.area)).size < items.length) problems.push('same_area');
  if (items.filter((item) => item.costly).length > 1) problems.push('too_many_costly');
  return problems;
}

function candidatesOf(
  draft: PlanDraft,
  startDay: string,
  line: string,
  suggested: readonly string[],
): Candidate[] {
  const words = line.split(/[\s,.!?]+/).filter((word) => word !== '');
  return planItems(draft).map((item) => ({
    id: item.id,
    area: item.area,
    quickDaily: isQuickDaily(item),
    onStartDay: isForDate(item, startDay),
    costly: COSTLY.test(item.title),
    worth:
      (suggested.includes(item.id) ? 3 : 0) +
      (isNamed(item.title, words) || isNamed(item.area, words) ? 2 : 0),
  }));
}

/** Which rules a choice breaks; empty when it is good. */
export function checkStarters(
  draft: PlanDraft,
  starters: readonly string[],
  startDay: string,
): StarterProblem[] {
  const all = candidatesOf(draft, startDay, '', []);
  return problemsOf(all.filter((item) => starters.includes(item.id)));
}

/**
 * The three to start with: the choice that breaks the fewest rules, then the
 * one closest to `draft.starters` and to the person's words, then the one
 * that comes first in the plan. The same input always gives the same three.
 * Returns fewer than three only when the plan has fewer; a draft like that
 * counts as failed.
 */
export function pickStarters(draft: PlanDraft, startDay: string, line = ''): string[] {
  const all = candidatesOf(draft, startDay, line, draft.starters);
  if (all.length <= STARTER_COUNT) return all.map((item) => item.id);
  let best: { ids: string[]; problems: number; worth: number } | null = null;
  // At most 41,664 choices of three among 64.
  for (let a = 0; a < all.length; a += 1) {
    for (let b = a + 1; b < all.length; b += 1) {
      for (let c = b + 1; c < all.length; c += 1) {
        const items = [all[a]!, all[b]!, all[c]!];
        const problems = problemsOf(items).length;
        if (best && problems > best.problems) continue;
        const worth = items.reduce((sum, item) => sum + item.worth, 0);
        if (!best || problems < best.problems || worth > best.worth) {
          best = { ids: items.map((item) => item.id), problems, worth };
        }
      }
    }
  }
  return best?.ids ?? [];
}
