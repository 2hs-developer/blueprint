import { describe, expect, it } from 'vitest';
import { keepWords } from '../src/lib/keep-words';

describe('keepWords', () => {
  it('joins the syllables of a word but leaves the spaces to break at', () => {
    expect(keepWords('매일 걷기')).toBe('매\u200D일 걷\u200D기');
  });

  it('joins every syllable of a longer word', () => {
    expect(keepWords('운동하기').split('\u200D')).toEqual(['운', '동', '하', '기']);
  });

  it('leaves other text alone', () => {
    expect(keepWords('AI 100% name@example.com')).toBe('AI 100% name@example.com');
  });
});
