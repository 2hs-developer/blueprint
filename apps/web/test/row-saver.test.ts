import { AppError } from '@blueprint/client';
import type { PlanDraft, PlanStart } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import { madeFromHand } from '../components/start-flow/made-from-hand';
import { createHandSent } from '../lib/hand-sent';
import { createRowSaver } from '../components/start-flow/row-saver';

const item = (id: string, title: string) => ({
  id,
  title,
  repeat: null,
  time_of_day: 'any' as const,
  due_date: null,
  ask: false,
});
const draftOf = (line: string, first = '산책'): PlanDraft => ({
  wish: '',
  end_day: null,
  areas: [{ title: '몸', items: [item('a1', first), item('a2', '물')] }],
  starters: ['a1'],
  line,
});
const rowOf = (draft: PlanDraft, version = 1): PlanStart => ({
  user_id: '00000000-0000-4000-8000-000000000001',
  line: draft.line ?? '',
  year: 2027,
  draft,
  picks: ['a1'],
  change_id: '00000000-0000-4000-8000-000000000002',
  making: 'ready',
  make_id: '00000000-0000-4000-8000-000000000003',
  making_since: '2026-12-26T03:00:00+00:00',
  fails: 0,
  created_at: '2026-12-26T03:00:00+00:00',
  updated_at: `v${version}`,
});
const rename = (id: string, title: string) => (draft: PlanDraft) => ({
  ...draft,
  areas: draft.areas.map((area) => ({
    ...area,
    items: area.items.map((one) => (one.id === id ? { ...one, title } : one)),
  })),
});

/** The server: only takes a save over the version that was read. */
function setUp() {
  const server = { row: rowOf(draftOf('몸')) as PlanStart | null, broken: false, saves: 0 };
  let shown: PlanStart | null = null;
  const saver = createRowSaver(
    {
      getPlanStart: async () => server.row,
      async savePlanStart(read, edit) {
        if (server.broken) throw new AppError('offline');
        if (!server.row || read.updated_at !== server.row.updated_at) {
          throw new AppError('plan_changed');
        }
        server.saves += 1;
        server.row = { ...server.row, ...edit, updated_at: `w${server.saves}` } as PlanStart;
        return server.row;
      },
    },
    (row) => (shown = row),
  );
  saver.adopt(server.row);
  return { server, saver, shown: () => shown! };
}
const titles = (row: PlanStart | null) => row!.draft!.areas[0]!.items.map(({ title }) => title);

describe('saving a plan before it starts', () => {
  it('keeps a save that failed and sends it with the next one', async () => {
    const { server, saver, shown } = setUp();
    server.broken = true;
    saver.change({ draft: rename('a1', '걷기') });
    await saver.flush();
    expect(titles(shown())).toEqual(['걷기', '물']);
    expect(titles(server.row)).toEqual(['산책', '물']);
    server.broken = false;
    saver.change({ picks: () => ['a2'] });
    await saver.flush();
    expect(titles(server.row)).toEqual(['걷기', '물']);
    expect(server.row!.picks).toEqual(['a2']);
    expect(server.saves).toBe(1);
  });

  it('picks on the row another tab has changed', async () => {
    const { server, saver, shown } = setUp();
    server.row = rowOf(draftOf('몸', '달리기'), 2);
    saver.change({ picks: () => ['a1', 'a2'] });
    await saver.flush();
    expect(titles(server.row)).toEqual(['달리기', '물']);
    expect(titles(shown())).toEqual(['달리기', '물']);
    expect(server.row!.picks).toEqual(['a1', 'a2']);
  });

  it('puts two renames together, and nothing on a plan of other words', async () => {
    const { server, saver, shown } = setUp();
    server.row = rowOf(draftOf('몸', '달리기'), 2);
    saver.change({ draft: rename('a2', '물 두 잔') });
    await saver.flush();
    expect(titles(server.row)).toEqual(['달리기', '물 두 잔']);
    server.row = rowOf(draftOf('여행', '비행기'), 3);
    saver.change({ draft: rename('a1', '걷기') });
    await saver.flush();
    expect(titles(server.row)).toEqual(['비행기', '물']);
    expect(titles(shown())).toEqual(['비행기', '물']);
  });

  it('says when the server has none any more', async () => {
    const { server, saver } = setUp();
    server.row = null;
    expect(await saver.refresh()).toMatchObject({ gone: true, row: { line: '몸' } });
  });
});

describe('lines whose start got no answer', () => {
  const plans: Record<string, string[]> = { old: ['물 한 잔', '책 읽기'], new: ['책 읽기'] };
  const boards = {
    listBoards: async () => Object.keys(plans).map((id) => ({ board: { id } })),
    getBoard: async (id: string) => ({
      goals: [
        { level: 'core', title: '2027년' },
        ...plans[id]!.map((title) => ({ level: 'action', title })),
      ],
    }),
  } as unknown as Parameters<typeof madeFromHand>[0];

  it('finds only a plan that was not there before, with exactly these items', async () => {
    expect(await madeFromHand(boards, ['책 읽기'], ['old'])).toBe(true);
    expect(await madeFromHand(boards, ['책 읽기'], ['old', 'new'])).toBe(false);
    // The older plan has it too, among others.
    expect(await madeFromHand(boards, ['물 한 잔'], [])).toBe(false);
    expect(await madeFromHand(boards, ['책 읽기', '책 읽기'], ['old'])).toBe(false);
    expect(await madeFromHand(boards, ['책 읽기', '물 한 잔'], [])).toBe(true);
  });

  it('remembers the plans from before for these lines only', async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: async (key: string) => map.get(key) ?? null,
      setItem: async (key: string, value: string) => void map.set(key, value),
      removeItem: async (key: string) => void map.delete(key),
    };
    await createHandSent(storage).write({ change_id: 'a', boards: ['old'] });
    const reopened = createHandSent(storage);
    expect(await reopened.read('a')).toEqual({ change_id: 'a', boards: ['old'] });
    expect(await reopened.read('b')).toBeNull();
    await reopened.clear();
    expect(await reopened.read('a')).toBeNull();
  });
});
