import type { Cell, GoalNode } from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER, rowsOf } from './helpers.js';

// 20261226000700: a write with a change id is applied once.
//
// NOT covered here: two calls at the same moment. PGlite has a single
// connection, so calls always run one after the other. supabase/README.md
// ("한 번만 적용") has the live check for it.

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const DAY = '2026-12-20';

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase({ seed: false });
  await db.query('insert into auth.users (id, email) values ($1, $2)', [DEMO_USER, 'demo@x.local']);
});

/** A board with one plain goal and one habit, in the caller's transaction. */
async function plan(tx: Transaction) {
  const { id } = await one<{ id: string }>(
    tx,
    `select public.create_board('계획', 2026, '핵심', '[{"title":"영역","actions":["읽기","걷기"]}]') as id`,
  );
  const cells = await rowsOf<Cell>(tx, 'cells', 'board_id = $1', [id]);
  const find = (title: string) => cells.find((cell) => cell.title === title)!;
  const habit = find('걷기').goal_node_id;
  await tx.query(`select public.set_goal_repeat($1, '{"kind":"daily"}', '2026-12-01')`, [habit]);
  return { board: id, cell: find('읽기').id, sub: find('영역').id, habit };
}

type Named = Record<string, unknown>;

/** Calls by argument name, the way the API does. */
async function call<T>(tx: Transaction, fn: string, args: Named): Promise<T> {
  const names = Object.keys(args);
  const list = names.map((name, index) => `${name} => $${index + 1}`).join(', ');
  const values = names.map((name) =>
    name === 'p_sub_goals' ? JSON.stringify(args[name]) : args[name],
  );
  return (await one<{ r: T }>(tx, `select to_jsonb(public.${fn}(${list})) as r`, values)).r;
}

/** Runs a call that must fail and leaves the transaction usable. */
async function refused(tx: Transaction, fn: string, args: Named): Promise<string> {
  await tx.exec('savepoint attempt');
  try {
    await call(tx, fn, args);
  } catch (error) {
    await tx.exec('rollback to savepoint attempt');
    return (error as Error).message;
  }
  throw new Error(`${fn} was not refused`);
}

const progress = (tx: Transaction, args: Named) => call<Cell>(tx, 'update_progress', args);
const check = (tx: Transaction, args: Named) => call<GoalNode>(tx, 'set_habit_check', args);
const pctOf = async (tx: Transaction, cell: string) =>
  (await rowsOf<Cell>(tx, 'cells', 'id = $1', [cell]))[0]!.progress_pct;
const logs = (tx: Transaction) => rowsOf(tx, 'progress_logs');

/** The records, read as the owner of the database. */
async function records(tx: Transaction) {
  await tx.exec('reset role');
  const { rows } = await tx.query<Record<string, unknown>>(
    'select user_id, change_id, result from app.applied_changes order by change_id, user_id',
  );
  await tx.exec('set local role authenticated');
  return rows;
}

const signIn = (tx: Transaction, user: string) =>
  tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);

describe('a repeated change id', () => {
  it('update_progress: first result, one log row, even after a later change', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      const args = { p_cell_id: cell, p_progress_pct: 40, p_note: '메모', p_change_id: ID };
      const first = await progress(tx, args);
      expect(await progress(tx, args)).toEqual(first);
      await progress(tx, { p_cell_id: cell, p_progress_pct: 70 });
      expect(await progress(tx, args)).toEqual(first);
      expect(await pctOf(tx, cell)).toBe(70);
      expect(await logs(tx)).toHaveLength(2);
    });
  });

  it('set_habit_check: one log row, and an unchecked day stays unchecked', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { habit } = await plan(tx);
      const args = { p_goal_id: habit, p_date: DAY, p_checked: true, p_change_id: ID };
      const first = await check(tx, args);
      expect(first.progress_pct).toBeGreaterThan(0);
      expect(await check(tx, args)).toEqual(first);
      expect(await rowsOf(tx, 'habit_checks')).toHaveLength(1);
      await check(tx, { p_goal_id: habit, p_date: DAY, p_checked: false });
      expect(await check(tx, args)).toEqual(first);
      expect(await rowsOf(tx, 'habit_checks')).toHaveLength(0);
      expect(await logs(tx)).toHaveLength(2);
    });
  });

  it('create_board: the same board, also at the board limit and after deleting it', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const args = {
        p_title: '새 계획',
        p_year: 2027,
        p_core_goal: '핵심',
        p_sub_goals: [{ title: '영역' }],
        p_view_type: 'mindmap',
        p_change_id: ID,
      };
      const id = await call<string>(tx, 'create_board', args);
      expect(await call(tx, 'create_board', args)).toBe(id);
      expect(await rowsOf(tx, 'boards')).toHaveLength(1);
      expect(await rowsOf(tx, 'board_views')).toHaveLength(2);
      await tx.query(
        `select public.create_board('b' || n, 2027, 'c') from generate_series(1, 49) n`,
      );
      expect(await call(tx, 'create_board', args)).toBe(id);
      expect(await refused(tx, 'create_board', { ...args, p_change_id: ID2 })).toMatch(
        /^too_many_boards/,
      );
      await tx.query('delete from public.boards where id = $1', [id]);
      expect(await call(tx, 'create_board', args)).toBe(id);
      expect(await rowsOf(tx, 'boards')).toHaveLength(49);
    });
  });

  it('is refused for a different request, whatever the function', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell, habit } = await plan(tx);
      const args = { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID };
      await progress(tx, args);
      const others: [string, Named][] = [
        ['update_progress', { ...args, p_progress_pct: 50 }],
        ['update_progress', { ...args, p_note: 'x' }],
        ['update_progress', { ...args, p_is_undo: true }],
        ['set_habit_check', { p_goal_id: habit, p_date: DAY, p_change_id: ID }],
        ['create_board', { p_title: 't', p_year: 2027, p_core_goal: 'c', p_change_id: ID }],
      ];
      for (const [fn, different] of others) {
        expect(await refused(tx, fn, different)).toMatch(/^change_id_reused/);
      }
      expect(await pctOf(tx, cell)).toBe(40);
      expect(await rowsOf(tx, 'boards')).toHaveLength(1);
    });
  });

  it('a refused write leaves no record, so the id can still be used', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell, sub } = await plan(tx);
      expect(
        await refused(tx, 'update_progress', {
          p_cell_id: sub,
          p_progress_pct: 40,
          p_change_id: ID,
        }),
      ).toMatch(/^derived_progress_locked/);
      expect(await records(tx)).toEqual([]);
      expect(
        (await progress(tx, { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID })).progress_pct,
      ).toBe(40);
    });
  });

  it('says not found when the goal was deleted since', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      const args = { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID };
      await progress(tx, args);
      await tx.query('select public.delete_cell($1)', [cell]);
      expect(await refused(tx, 'update_progress', args)).toMatch(/^cell_not_found/);
    });
  });
});

describe('another user', () => {
  it('can use the same id and learns nothing from it', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      const mine = { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID };
      await progress(tx, mine);

      await signIn(tx, OTHER_USER);
      // The same answer as for a cell and an id that never existed.
      const answer = await refused(tx, 'update_progress', mine);
      expect(answer).toMatch(/^cell_not_found/);
      expect(await refused(tx, 'update_progress', { ...mine, p_change_id: ID2 })).toBe(answer);
      expect(await refused(tx, 'update_progress', { ...mine, p_expected_pct: 0 })).toBe(answer);
      const board = { p_title: 't', p_year: 2027, p_core_goal: 'c', p_change_id: ID };
      const id = await call<string>(tx, 'create_board', board);
      expect(await rowsOf(tx, 'boards')).toMatchObject([{ id, user_id: OTHER_USER }]);
      expect(await records(tx)).toHaveLength(2);
    });
  });

  it('nobody can reach the records through the API roles', async () => {
    for (const role of ['authenticated', 'anon', 'service_role'] as const) {
      for (const sql of [
        'select * from app.applied_changes',
        'delete from app.applied_changes',
        `select app.applied_change('${DEMO_USER}', '${ID}', '')`,
        `select app.record_applied_change('${DEMO_USER}', '${ID}', '', '{}')`,
      ]) {
        await expect(
          asRole(db, role, DEMO_USER, (tx) => tx.query(sql)),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
      }
    }
    const { rls } = await one<{ rls: boolean }>(
      db,
      `select relrowsecurity as rls from pg_class where oid = 'app.applied_changes'::regclass`,
    );
    expect(rls).toBe(true);
  });

  it('a visitor cannot call the replaced functions; a missing login is refused', async () => {
    const sql = `select public.create_board('t', 2027, 'c', p_change_id => '${ID}')`;
    await expect(asRole(db, 'anon', null, (tx) => tx.query(sql))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asRole(db, 'authenticated', null, (tx) => tx.query(sql))).rejects.toThrow(
      /not_authenticated/,
    );
  });
});

describe('expected percentage', () => {
  it('refuses when the goal moved, and the same id may try again', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      await progress(tx, { p_cell_id: cell, p_progress_pct: 30 });
      const args = { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID };
      expect(await refused(tx, 'update_progress', { ...args, p_expected_pct: 0 })).toBe(
        'progress_conflict: the goal is at 30 percent, not 0',
      );
      expect(await pctOf(tx, cell)).toBe(30);
      const saved = await progress(tx, { ...args, p_expected_pct: 30 });
      expect(saved.progress_pct).toBe(40);
      // Applied: the repeat is answered although the goal is not at 30 now.
      expect(await progress(tx, { ...args, p_expected_pct: 30 })).toEqual(saved);
      expect(await logs(tx)).toHaveLength(2);
    });
  });

  it('works without an id', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      const args = { p_cell_id: cell, p_progress_pct: 40 };
      expect(await refused(tx, 'update_progress', { ...args, p_expected_pct: 5 })).toMatch(
        /^progress_conflict/,
      );
      expect((await progress(tx, { ...args, p_expected_pct: 0 })).progress_pct).toBe(40);
    });
  });
});

describe('calls without the new arguments', () => {
  it('resolve to one function each and repeat like before', async () => {
    const { rows } = await db.query<{ proname: string; n: number }>(
      `select proname, count(*)::int as n from pg_proc
       where pronamespace = 'public'::regnamespace
         and proname in ('update_progress', 'set_habit_check', 'create_board')
       group by proname`,
    );
    expect(rows.map((row) => row.n)).toEqual([1, 1, 1]);
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell, habit } = await plan(tx);
      // Exactly what the live web app sends.
      const old = {
        p_cell_id: cell,
        p_progress_pct: 40,
        p_status: null,
        p_note: '메모',
        p_source: 'web',
      };
      await progress(tx, old);
      await progress(tx, { ...old, p_is_undo: true });
      const day = { p_goal_id: habit, p_date: DAY, p_checked: true, p_source: 'web' };
      await check(tx, day);
      await check(tx, day);
      expect(await logs(tx)).toHaveLength(3);
      const board = { p_title: 't', p_year: 2027, p_core_goal: 'c', p_sub_goals: [] };
      const first = await call(tx, 'create_board', board);
      expect(await call(tx, 'create_board', board)).not.toBe(first);
      expect(await records(tx)).toEqual([]);
    });
  });
});

describe('the records', () => {
  it('hold no text, and go away with the account', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      await progress(tx, { p_cell_id: cell, p_progress_pct: 40, p_note: '비밀', p_change_id: ID });
      const [record] = await records(tx);
      expect(Object.keys(record!.result as object).sort()).toEqual([
        'progress_pct',
        'status',
        'updated_at',
      ]);
      await signIn(tx, OTHER_USER);
      const board = { p_title: 't', p_year: 2027, p_core_goal: 'c', p_change_id: ID };
      await call(tx, 'create_board', board);

      await tx.exec('set local role service_role');
      const { counts } = await one<{ counts: Record<string, number> }>(
        tx,
        'select public.account_delete_data($1) as counts',
        [DEMO_USER],
      );
      expect(counts.applied_changes).toBe(1);
      expect(await records(tx)).toMatchObject([{ user_id: OTHER_USER }]);
      // A row written between the two steps of a deletion goes with the login.
      await tx.exec('reset role');
      await tx.query('delete from auth.users where id = $1', [OTHER_USER]);
      expect(await records(tx)).toEqual([]);
    });
  });

  it('expire after 30 days, a few with each new one, whoever they belong to', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      await tx.exec('reset role');
      await tx.query(
        `insert into app.applied_changes (user_id, change_id, request_hash, result, created_at)
         select $1, gen_random_uuid(), '', '{}', now() - interval '31 days'
         from generate_series(1, 25)`,
        [OTHER_USER],
      );
      await tx.query(
        `insert into app.applied_changes (user_id, change_id, request_hash, result, created_at)
         values ($1, $2, '', '{}', now() - interval '29 days')`,
        [OTHER_USER, ID2],
      );
      await tx.exec('set local role authenticated');
      await progress(tx, { p_cell_id: cell, p_progress_pct: 1, p_change_id: ID });
      expect(await records(tx)).toHaveLength(7);
      await check(tx, {
        p_goal_id: (await rowsOf<GoalNode>(tx, 'goal_nodes', `title = '걷기'`))[0]!.id,
        p_date: DAY,
        p_change_id: ID2,
      });
      expect((await records(tx)).map((row) => row.change_id)).toEqual([ID, ID2, ID2]);
    });
  });

  it('are limited to 600 an hour, and a repeat is still answered then', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { cell } = await plan(tx);
      const args = { p_cell_id: cell, p_progress_pct: 40, p_change_id: ID };
      const first = await progress(tx, args);
      await tx.exec('reset role');
      await tx.query(
        `insert into app.applied_changes (user_id, change_id, request_hash, result)
         select $1, gen_random_uuid(), '', '{}' from generate_series(1, 599)`,
        [DEMO_USER],
      );
      await tx.exec('set local role authenticated');
      expect(await progress(tx, args)).toEqual(first);
      expect(await refused(tx, 'update_progress', { ...args, p_change_id: ID2 })).toMatch(
        /^too_many_progress_updates/,
      );
    });
  });
});
