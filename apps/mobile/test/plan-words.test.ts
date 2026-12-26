import { describe, expect, it } from 'vitest';
import { isOver, onClosing, overText, withColor } from '../src/plan/words';

describe('a date that has passed', () => {
  it('is said as a date', () => {
    expect(overText('2027-05-10')).toBe('5월 10일까지였어요');
  });

  it('is one before today, for something done once', () => {
    expect(isOver({ repeat: null, due_date: '2027-05-10' }, '2027-05-11')).toBe(true);
    expect(isOver({ repeat: null, due_date: '2027-05-10' }, '2027-05-10')).toBe(false);
    expect(isOver({ repeat: null, due_date: null }, '2027-05-11')).toBe(false);
    expect(isOver({ repeat: {}, due_date: '2027-05-10' }, '2027-05-11')).toBe(false);
  });
});

it('names the colour of a dot', () => {
  expect(withColor('건강, 10%', '#0e9f6e')).toBe('건강, 10%, 초록');
  expect(withColor('건강, 10%', null)).toBe('건강, 10%');
});

it('lets go of a sheet that could not save, except for "완료"', () => {
  expect(onClosing('away', false)).toBe('save');
  expect(onClosing('away', true)).toBe('leave');
  expect(onClosing('done', true)).toBe('save');
});
