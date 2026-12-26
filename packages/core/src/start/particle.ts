// Korean particles depend on how the word before them ends.

export type ParticlePair = '이에요/예요' | '이/가' | '을/를' | '은/는' | '과/와' | '으로/로';

const RIEUL = 8;
/** Final sound of each digit as it is read: 영 일 이 삼 사 오 육 칠 팔 구. */
const DIGIT_FINALS = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];

/** 0 for a word that ends in a vowel, else some number; `RIEUL` for ㄹ. */
function finalSound(word: string): number {
  // Quotes, brackets and full stops are not read.
  const end = word.replace(/[^가-힣0-9a-z]+$/i, '').slice(-2);
  const last = end.slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code < 11172) return code % 28;
  if (/\d/.test(last)) return DIGIT_FINALS[Number(last)] ?? 0;
  if (/le$/i.test(end) || /l$/i.test(last)) return RIEUL;
  return /[mn]$/i.test(last) ? 4 : 0;
}

/** The word with the fitting particle: ("물", "을/를") is "물을". */
export function withParticle(word: string, pair: ParticlePair): string {
  const [afterConsonant = '', afterVowel = ''] = pair.split('/');
  const final = finalSound(word);
  const closed = final !== 0 && !(pair === '으로/로' && final === RIEUL);
  return word + (closed ? afterConsonant : afterVowel);
}
