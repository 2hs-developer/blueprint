const JOINER = '\u200D';

/**
 * Android breaks a line in the middle of a Korean word; iOS and browsers can
 * be told not to. An invisible joiner between the syllables of a word has the
 * same effect there. A word longer than the line still breaks.
 */
export function keepWords(text: string): string {
  return text.replace(/([가-힣])(?=[가-힣])/g, `$1${JOINER}`);
}
