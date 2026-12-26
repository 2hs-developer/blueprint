import { expect, it } from 'vitest';
import { createMemoDrafts } from '../lib/memo-drafts';

it('saves a typed memo on the way out, once', () => {
  const drafts = createMemoDrafts();
  drafts.type('goal', '새 메모', '예전 메모');
  expect(drafts.leave('goal')).toBe('새 메모');
  // While that is on its way, or after it failed, the next press leaves.
  expect(drafts.leave('goal')).toBeNull();
});

it('has nothing to save when the text is as it was', () => {
  const drafts = createMemoDrafts();
  expect(drafts.leave('goal')).toBeNull();
  drafts.type('goal', '메모!', '메모');
  drafts.type('goal', '메모', '메모');
  drafts.type('empty', '', null);
  expect(drafts.leave('goal')).toBeNull();
  expect(drafts.leave('empty')).toBeNull();
});

it('keeps the text when saving failed, and tries again next time', () => {
  const drafts = createMemoDrafts();
  drafts.type('goal', '새 메모', null);
  drafts.leave('goal');
  expect(drafts.open('goal', null)).toBe('새 메모');
  expect(drafts.leave('goal')).toBe('새 메모');
});

it('forgets a saved text, but not what was typed after it', () => {
  const drafts = createMemoDrafts();
  drafts.type('goal', '하나', null);
  drafts.type('goal', '하나 둘', null);
  drafts.saved('goal', '하나');
  expect(drafts.leave('goal')).toBe('하나 둘');
  drafts.saved('goal', '하나 둘');
  expect(drafts.open('goal', '하나 둘')).toBe('하나 둘');
  expect(drafts.leave('goal')).toBeNull();
});
