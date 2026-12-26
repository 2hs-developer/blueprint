import { createStartDraftStore } from '@blueprint/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createKeeper,
  forgetPerson,
  forgetStart,
  goneCount,
  readShape,
  saveShape,
} from '../src/flow/drafts';
import {
  NOTHING_LEFT,
  isTheirs,
  leftAfter,
  madeFromHand,
  redoLineOf,
  type Left,
} from '../src/flow/whose';

const kept = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/lib/storage', () => ({
  secureStorage: {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
  },
}));

beforeEach(() => kept.clear());

const A = 'a@example.com';
const B = 'b@example.com';
const ofA: Left = { email: A, line: true, hand: true };

describe('whose words these are', () => {
  it('leaves the words of one account to it, also after somebody changed them', () => {
    expect(isTheirs(ofA, false, ' A@Example.com ')).toBe(true);
    expect(isTheirs(ofA, true, B)).toBe(false);
  });

  it('gives words without an address only to who typed them', () => {
    expect(isTheirs(NOTHING_LEFT, true, B)).toBe(true);
    expect(isTheirs(NOTHING_LEFT, false, B)).toBe(false);
  });

  it('frees the fields once nothing of the other account is in them', () => {
    const noLine = leftAfter(ofA, { line: ' ' });
    expect(noLine).toEqual({ email: A, line: false, hand: true });
    // Something else typed into the emptied field does not bring it back.
    expect(leftAfter(noLine, { line: '새 글' })).toEqual(noLine);
    expect(leftAfter(noLine, { hand: '' })).toEqual(NOTHING_LEFT);
    expect(leftAfter(ofA, { line: '조금 고친 글' })).toEqual(ofA);
  });
});

describe('what waits to be kept', () => {
  const storage = () => {
    const map = new Map<string, string>();
    return createStartDraftStore({
      getItem: async (key) => map.get(key) ?? null,
      setItem: async (key, value) => void map.set(key, value),
      removeItem: async (key) => void map.delete(key),
      getAllKeys: async () => [...map.keys()],
    });
  };

  it('is forgotten with the rest: a late save brings nothing back', async () => {
    const store = storage();
    const keeper = createKeeper(store);
    keeper.keep({ line: '비밀' });
    await keeper.forget();
    await keeper.flush({ id: 'a', email: A });
    expect(await store.read(null)).toEqual({ state: 'none' });
  });

  it('is saved as one change', async () => {
    const store = storage();
    const keeper = createKeeper(store);
    keeper.keep({ way: 'line', pressed: true });
    keeper.keep({ line: '운동' });
    await keeper.flush({ id: 'a', email: A });
    expect(await store.read({ id: 'a', email: A })).toMatchObject({
      state: 'own',
      draft: { line: '운동', way: 'line', pressed: true, email: A },
    });
  });
});

describe('the chosen shape', () => {
  it('is for the one who chose it, until the plan starts', async () => {
    await saveShape('a', 'mindmap');
    expect(await readShape('a')).toBe('mindmap');
    expect(await readShape('b')).toBeNull();
    expect(await readShape(null)).toBeNull();
    await forgetStart();
    expect(await readShape('a')).toBeNull();
  });
});

it('begins anew only when a person leaves, not when a plan starts', async () => {
  const before = goneCount();
  await forgetStart();
  expect(goneCount()).toBe(before);
  await forgetPerson();
  expect(goneCount()).toBe(before + 1);
});

it('keeps what was changed for another try', () => {
  expect(redoLineOf('고친 글', '처음 글', '처음 글')).toBe('고친 글');
  expect(redoLineOf(null, '처음 글', '')).toBe('처음 글');
  expect(redoLineOf('', '처음 글', '')).toBe('');
});

describe('a list whose answer was lost', () => {
  const items = [{ title: '물 한 잔' }, { title: '산책' }];
  const at = '2026-12-26T10:00:00.000Z';
  const plan = (id: string, created_at: string, titles: string[]) => ({ id, created_at, titles });

  it('is found among the plans made since', () => {
    const plans = [
      plan('old', '2026-12-20T10:00:00.000Z', ['물 한 잔', '산책']),
      plan('other', '2026-12-26T10:00:05.000Z', ['물 한 잔']),
      plan('made', '2026-12-26T10:00:05.000Z', ['할 일', '산책', '물 한 잔']),
    ];
    expect(madeFromHand(items, at, plans)).toBe('made');
    expect(madeFromHand(items, at, plans.slice(0, 2))).toBeNull();
    expect(madeFromHand([], at, plans)).toBeNull();
  });
});
