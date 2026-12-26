import { describe, expect, it } from 'vitest';
import { isOver, losesProgress, onClosing, overText, withColor } from '../src/plan/words';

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

describe('a goal that starts to repeat', () => {
  it('says that its percent goes, also when it was finished', () => {
    expect(losesProgress(100, 'once', 'daily')).toContain('100%');
    expect(losesProgress(40, 'once', 'weekly')).toContain('40%');
  });

  it('says nothing when there is nothing to lose', () => {
    expect(losesProgress(0, 'once', 'daily')).toBeNull();
    expect(losesProgress(40, 'daily', 'weekly')).toBeNull();
    expect(losesProgress(100, 'once', 'once')).toBeNull();
  });
});
