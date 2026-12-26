import { PLAN_TEXT_MAX_LENGTH, PLAN_TEXT_MIN_LENGTH } from '@blueprint/shared-types';

/** Words of someone who may be in danger. They get help, not a plan. */
const DISTRESS = /죽고\s?싶|자살|사라지고\s?싶|죽을래/;
/** Only single letters, sounds and marks: "ㅋㅋㅋㅋ", "ㅁㄴㅇㄹ". */
const NO_WORDS = /^[ㄱ-ㅎㅏ-ㅣ\s~!.?]+$/;

export type PlanTextCheck = 'ok' | 'care' | 'empty' | 'too_long' | 'too_short' | 'unclear';

/**
 * The one check before a text goes to the AI. The screens use it to answer at
 * once, the `make-plan` function to be sure. `unclear` is asked about once:
 * the second time, go on with what there is.
 */
export function checkPlanText(text: string): PlanTextCheck {
  const line = text.trim();
  if (DISTRESS.test(line)) return 'care';
  if (line === '') return 'empty';
  if (line.length > PLAN_TEXT_MAX_LENGTH) return 'too_long';
  if (line.length < PLAN_TEXT_MIN_LENGTH) return 'too_short';
  return NO_WORDS.test(line) ? 'unclear' : 'ok';
}
