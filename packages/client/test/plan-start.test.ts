import { readPlanLines } from '@blueprint/core';
import type { PlanStart, StartPlanInput } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  NoConsentError,
  START_DRAFT_KEY,
  clearOfflineData,
  createMemoryStorage,
  createStartApi,
  createStartDraftStore,
  laterLine,
  type OfflineStorage,
} from '../src/index.js';

const ID = '00000000-0000-4000-8000-000000000001';
const ME = { id: 'me', email: 'me@example.com' };
const OTHER = { id: 'other', email: 'other@example.com' };
const LINE = '내년엔 몸 좀 챙기고 싶어';

function device(storage: OfflineStorage = createMemoryStorage()) {
  const time = { ms: Date.parse('2026-12-26T03:00:00Z') };
  const store = createStartDraftStore(storage, { now: () => new Date(time.ms) });
  return { storage, store, later: (hours: number) => void (time.ms += hours * 3_600_000) };
}

describe('what was typed, on this device', () => {
  it('survives the signed-out clean-up and goes on after sign-up', async () => {
    const { storage, store } = device();
    expect(await store.save({ line: LINE, pressed: true }, null)).toBe(true);
    await store.save({ email: 'Me@Example.com ' }, null);
    await clearOfflineData(storage);
    expect(await store.read(ME)).toMatchObject({
      state: 'own',
      draft: { line: LINE, pressed: true },
    });
  });

  it('keeps which button it was and the choice of 1 January', async () => {
    const { store } = device();
    await store.save({ line: LINE, pressed: true, way: 'hand', january: ID }, null);
    await store.save({ line: `${LINE}!` }, null);
    expect(await store.read(null)).toMatchObject({ draft: { way: 'hand', january: ID } });
    await store.save({ way: 'line', january: null }, null);
    expect(await store.read(null)).toMatchObject({ draft: { way: 'line', january: null } });
  });

  it('reads a draft kept before those two were', async () => {
    const { storage, store } = device();
    await store.save({ line: LINE, pressed: true, way: 'line' }, null);
    const old = JSON.parse((await storage.getItem(START_DRAFT_KEY))!) as Record<string, unknown>;
    delete old.way;
    delete old.january;
    await storage.setItem(START_DRAFT_KEY, JSON.stringify(old));
    expect(await store.read(null)).toMatchObject({
      state: 'own',
      draft: { line: LINE, pressed: true, way: null, january: null },
    });
  });

  it('is not given to another account, and is replaced by what that one types', async () => {
    const { store } = device();
    await store.save({ line: LINE, pressed: true, email: ME.email }, null);
    expect(await store.read(OTHER)).toEqual({ state: 'other' });
    await store.save({ line: '새 글' }, OTHER);
    expect(await store.read(OTHER)).toMatchObject({
      state: 'own',
      draft: { line: '새 글', pressed: false, hand: null },
    });
    expect(await store.read(ME)).toEqual({ state: 'other' });
  });

  it('says so when nobody gave an address', async () => {
    const { store } = device();
    await store.save({ line: LINE, pressed: true }, null);
    expect((await store.read(ME)).state).toBe('unclaimed');
    expect((await store.read(null)).state).toBe('own');
  });

  it('is gone after seven days without a change, and after a sign-out', async () => {
    const { store, storage, later } = device();
    await store.save({ line: LINE }, ME);
    later(24 * 6);
    await store.save({ pressed: true }, ME);
    later(24 * 6);
    expect((await store.read(ME)).state).toBe('own');
    later(24);
    expect(await store.read(ME)).toEqual({ state: 'none' });
    expect(await storage.getItem(START_DRAFT_KEY)).toBeNull();
    await store.save({ line: LINE }, ME);
    await store.clear();
    expect(await store.read(ME)).toEqual({ state: 'none' });
  });

  it('keeps lines written by hand, with one change id for all of them', async () => {
    const { store } = device();
    const hand = (text: string) => ({ text, items: readPlanLines(text), picks: ['h1'] });
    await store.save({ hand: hand('책 매일 읽기') }, null);
    const first = await store.read(null);
    await store.save({ hand: hand('책 매일 읽기\n이사하기') }, null);
    const second = await store.read(null);
    if (first.state !== 'own' || second.state !== 'own') throw new Error('not kept');
    expect(second.draft.hand).toMatchObject(hand('책 매일 읽기\n이사하기'));
    expect(second.draft.hand!.change_id).toBe(first.draft.hand!.change_id);
    await store.save({ hand: null }, null);
    expect(await store.read(null)).toMatchObject({ draft: { hand: null } });
  });

  it('gives changed lines a new change id once they were sent', async () => {
    const { store } = device();
    const hand = (text: string) => ({ text, items: readPlanLines(text), picks: ['h1'] });
    const idOf = async () => {
      const read = await store.read(ME);
      return read.state === 'own' ? read.draft.hand!.change_id : null;
    };
    await store.save({ hand: hand('책 매일 읽기') }, ME);
    const first = await idOf();
    await store.save({ sent: true }, ME);
    // The same lines again are the same plan.
    await store.save({ hand: hand('책 매일 읽기') }, ME);
    expect(await idOf()).toBe(first);
    await store.save({ hand: hand('물 마시기') }, ME);
    const second = await idOf();
    expect(second).not.toBe(first);
    // Not sent yet: one number until it is.
    await store.save({ hand: hand('물 매일 마시기') }, ME);
    expect(await idOf()).toBe(second);
  });

  it('does not show a guest what someone signed in wrote', async () => {
    const { store } = device();
    await store.save({ line: LINE }, null);
    expect((await store.read(null)).state).toBe('own');
    await store.save({ line: `${LINE}!` }, ME);
    expect(await store.read(null)).toEqual({ state: 'other' });
    expect(await store.read(ME)).toMatchObject({ state: 'own', draft: { line: `${LINE}!` } });
    await store.save({ line: '새 글' }, null);
    expect(await store.read(ME)).toMatchObject({ state: 'unclaimed', draft: { line: '새 글' } });
  });

  it('drops what it cannot read and says when it cannot keep anything', async () => {
    const broken = device(createMemoryStorage({ [START_DRAFT_KEY]: '{"version":1}' }));
    expect(await broken.store.read(null)).toEqual({ state: 'none' });
    const full = device({
      ...createMemoryStorage(),
      setItem: () => Promise.reject(new Error('full')),
    });
    expect(await full.store.save({ line: LINE }, null)).toBe(false);
  });

  it('goes on with the line written later', () => {
    const server = { line: LINE, making_since: '2026-12-26T03:00:00+00:00' };
    const typed = (line: string, line_at: string) => ({ line, line_at });
    expect(laterLine(typed('새 글', '2026-12-26T04:00:00.000Z'), server)).toBe('device');
    expect(laterLine(typed('옛 글', '2026-12-26T02:00:00.000Z'), server)).toBe('server');
    expect(laterLine(typed(LINE, '2026-12-26T04:00:00.000Z'), server)).toBe('server');
    expect(laterLine(typed('글', '2026-12-26T04:00:00.000Z'), null)).toBe('device');
    expect(laterLine(null, null)).toBeNull();
  });
});

describe('start api', () => {
  const ROW: PlanStart = {
    user_id: ID,
    line: LINE,
    year: 2027,
    draft: null,
    picks: [],
    change_id: ID,
    making: 'making',
    make_id: ID,
    making_since: '2026-12-26T03:00:00+00:00',
    fails: 0,
    created_at: '2026-12-26T03:00:00+00:00',
    updated_at: '2026-12-26T03:00:00.123456+00:00',
  };

  function fake(answer: { data?: unknown; error?: unknown }) {
    const calls: unknown[][] = [];
    const result = { data: null, error: null, ...answer };
    const chain: Record<string, unknown> = {
      maybeSingle: async () => result,
      then: (resolve: (value: unknown) => unknown) => resolve(result),
    };
    for (const method of ['select', 'update', 'delete', 'eq']) {
      chain[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return chain;
      };
    }
    const client = {
      from: () => chain,
      rpc: async (...args: unknown[]) => {
        calls.push(args);
        return result;
      },
      functions: {
        invoke: async (...args: unknown[]) => {
          calls.push(args);
          return result;
        },
      },
    } as unknown as SupabaseClient;
    return { api: createStartApi(client), calls };
  }

  it('reads the plan that has not started', async () => {
    expect(await fake({ data: { ...ROW, draft_line: LINE } }).api.getPlanStart()).toEqual(ROW);
    expect(await fake({}).api.getPlanStart()).toBeNull();
  });

  it('asks for a plan, and tells failures apart', async () => {
    const input = { line: LINE, year: 2027, start_day: '2026-12-27' };
    const { api, calls } = fake({ data: { result: 'ready' } });
    expect(await api.makePlan(input)).toBe('ready');
    expect(calls).toEqual([['make-plan', { body: input }]]);
    const failing = (error: unknown) => fake({ error }).api.makePlan(input);
    await expect(failing({ name: 'FunctionsFetchError' })).rejects.toMatchObject({
      code: 'offline',
    });
    await expect(
      failing({ name: 'FunctionsHttpError', context: { status: 401 } }),
    ).rejects.toMatchObject({ code: 'session_expired' });
    await expect(fake({ data: { result: 'x' } }).api.makePlan(input)).rejects.toMatchObject({
      code: 'unknown',
    });
    const short = fake({});
    await expect(short.api.makePlan({ ...input, line: '몸' })).rejects.toMatchObject({
      code: 'invalid_input',
    });
    expect(short.calls).toEqual([]);
  });

  it('saves only over what was read', async () => {
    const { api, calls } = fake({ data: { ...ROW, picks: ['0-1'] } });
    expect((await api.savePlanStart(ROW, { picks: ['0-1'] })).picks).toEqual(['0-1']);
    expect(calls).toEqual([
      ['update', { picks: ['0-1'] }],
      ['eq', 'change_id', ROW.change_id],
      ['eq', 'updated_at', ROW.updated_at],
      ['select', '*'],
    ]);
    await expect(fake({}).api.savePlanStart(ROW, { picks: [] })).rejects.toMatchObject({
      code: 'plan_changed',
    });
  });

  it('starts a plan with its change id and checks it first', async () => {
    const plan: StartPlanInput = {
      title: '계획',
      wish: '',
      line: null,
      view_type: 'task_list',
      start_day: '2026-12-27',
      end_day: '2027-12-31',
      areas: [
        {
          title: '몸',
          items: [{ title: '걷기', repeat: null, time_of_day: 'any', due_date: null, doing: true }],
        },
      ],
    };
    const answer = { board_id: ID, repeated: false };
    const { api, calls } = fake({ data: answer });
    expect(await api.startPlan(plan, ID)).toEqual(answer);
    expect(calls).toEqual([['start_plan', { p_plan: plan, p_change_id: ID }]]);
    await expect(api.startPlan({ ...plan, areas: [] }, ID)).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(
      fake({ error: { message: 'nothing_picked: pick one' } }).api.startPlan(plan, ID),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      fake({ error: { message: 'no_consent: agree first' } }).api.startPlan(plan, ID),
    ).rejects.toBeInstanceOf(NoConsentError);
  });
});
