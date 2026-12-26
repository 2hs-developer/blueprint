import {
  ProgressLogSchema,
  type Cell,
  type GoalNode,
  type ProgressLog,
} from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER, rowsOf } from './helpers.js';

// Migration 20261226000400: undo flag, progress write limit, habit guards,
// duplicate_board with habits, and the home's bounded history read.
// Unlike habits.test.ts this file runs against the real clock.

let db: PGlite;
let boardId: string;
/** Two action goals of the seeded full board that are not habits. */
let plain: Cell;
let second: Cell;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** A calendar date `days` away from today's date in the given UTC offset. */
const dateAt = (days: number, offsetHours = 0) =>
  new Date(Date.now() + offsetHours * 60 * 60 * 1000 + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);

/**
 * Like `asUser`, but `prepare` first runs as the database owner in the same
 * transaction (to place rows a user cannot write). Always rolls back.
 */
async function prepared<T>(
  userId: string,
  prepare: (tx: Transaction) => Promise<void>,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  let failure: unknown;
  await db.transaction(async (tx) => {
    try {
      await prepare(tx);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await tx.exec('set local role authenticated');
      result = await fn(tx);
    } catch (error) {
      failure = error;
    }
    await tx.rollback();
  });
  if (failure) throw failure;
  return result as T;
}

/** History that is already there, whatever the limit says about new rows. */
async function insertLogs(tx: Transaction, goalId: string, count: number, age: string) {
  await tx.exec('alter table public.progress_logs disable trigger progress_logs_limit');
  await tx.query(
    `insert into public.progress_logs (goal_node_id, previous_pct, new_pct, source, logged_at)
     select $1, 0, 10, 'web', now() - $3::interval from generate_series(1, $2::int)`,
    [goalId, count, age],
  );
  await tx.exec('alter table public.progress_logs enable trigger progress_logs_limit');
}

const logsOf = (tx: Transaction | PGlite, goalId: string) =>
  rowsOf<ProgressLog>(tx, 'progress_logs', 'goal_node_id = $1', [goalId]);

const goalOf = async (tx: Transaction | PGlite, goalId: string) =>
  (await rowsOf<GoalNode>(tx, 'goal_nodes', 'id = $1', [goalId]))[0] as GoalNode;

const setRepeat = (tx: Transaction, goalId: string, rule: unknown, from: string) =>
  tx.query(`select public.set_goal_repeat($1, $2::jsonb, $3::date, 'web')`, [
    goalId,
    JSON.stringify(rule),
    from,
  ]);

const setCheck = (tx: Transaction, goalId: string, date: string, checked = true) =>
  tx.query(`select public.set_habit_check($1, $2::date, $3, 'app')`, [goalId, date, checked]);

beforeAll(async () => {
  db = await createDatabase();
  boardId = (
    await one<{ id: string }>(db, `select id from public.boards where title = '2027 나의 청사진'`)
  ).id;
  const cells = await rowsOf<Cell>(
    db,
    'cells',
    `board_id = $1 and level = 'action' and progress_pct = 0
     and not exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = t.goal_node_id)
     and not exists (select 1 from public.goal_nodes c where c.parent_goal_id = t.goal_node_id)`,
    [boardId],
  );
  expect(cells.length).toBeGreaterThan(1);
  [plain, second] = cells as [Cell, Cell];
});

describe('undo flag on progress logs', () => {
  it('is false unless the caller says the change is an undo', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(`select public.update_progress($1, 40)`, [plain.id]);
      await tx.query(`select public.update_progress($1, 60, null, null, 'web')`, [plain.id]);
      await tx.query(
        `select public.update_progress(p_cell_id => $1, p_progress_pct => 40, p_is_undo => true)`,
        [plain.id],
      );
      const logs = (await logsOf(tx, plain.goal_node_id)).sort((a, b) => a.new_pct - b.new_pct);
      for (const log of logs) expect(ProgressLogSchema.strict().parse(log)).toEqual(log);
      expect(logs.map((log) => [log.previous_pct, log.new_pct, log.is_undo]).sort()).toEqual(
        [
          [0, 40, false],
          [40, 60, false],
          [60, 40, true],
        ].sort(),
      );
    });
  });

  it('undoing to 0% with status todo puts the goal back to not started', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(`select public.update_progress($1, 10)`, [plain.id]);
      // 0% alone keeps "in progress" (PRD 4.4-6); the home sends status todo too.
      await tx.query(
        `select public.update_progress(p_cell_id => $1, p_progress_pct => 0, p_status => 'todo', p_is_undo => true)`,
        [plain.id],
      );
      expect(await goalOf(tx, plain.goal_node_id)).toMatchObject({
        progress_pct: 0,
        status: 'todo',
      });
    });
  });

  it('the MCP function keeps its five inputs and never writes an undo', async () => {
    await asRole(db, 'service_role', null, async (tx) => {
      await tx.query(`select public.mcp_update_progress($1, $2, 30, null, '메모')`, [
        DEMO_USER,
        plain.id,
      ]);
      const [log] = await logsOf(tx, plain.goal_node_id);
      expect(log).toMatchObject({ new_pct: 30, source: 'mcp', is_undo: false, delta_note: '메모' });
    });
    const signatures = await db.query<{ args: string }>(
      `select pg_get_function_identity_arguments(p.oid) as args
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'app') and p.proname in ('update_progress', 'mcp_update_progress', 'update_progress_direct')
       order by 1`,
    );
    // One function per entry point: no overload left that could make a call ambiguous.
    expect(signatures.rows).toHaveLength(3);
  });
});

describe('progress write limit (600 history rows per user and hour)', () => {
  it('refuses the 601st change with too_many_progress_updates', async () => {
    await prepared(
      DEMO_USER,
      async (tx) => {
        // The seed's own history rows are recent too: fill up to 599.
        const used = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from public.progress_logs l
           join public.goal_nodes g on g.id = l.goal_node_id
           where g.user_id = $1 and l.logged_at > now() - interval '1 hour'`,
          [DEMO_USER],
        );
        await insertLogs(tx, plain.goal_node_id, 599 - used.n, '10 minutes');
      },
      async (tx) => {
        await tx.query(`select public.update_progress($1, 20)`, [second.id]);
        await tx.query('savepoint before_refusal');
        await expect(
          tx.query(`select public.update_progress($1, 30)`, [second.id]),
        ).rejects.toThrow(/too_many_progress_updates/);
        await tx.query('rollback to savepoint before_refusal');
        // Nothing was written by the refused call.
        expect((await goalOf(tx, second.goal_node_id)).progress_pct).toBe(20);
      },
    );
  });

  it('counts only the last hour, and only the caller', async () => {
    await prepared(
      DEMO_USER,
      (tx) => insertLogs(tx, plain.goal_node_id, 700, '61 minutes').then(() => undefined),
      async (tx) => {
        await tx.query(`select public.update_progress($1, 20)`, [second.id]);
      },
    );
    await prepared(
      OTHER_USER,
      (tx) => insertLogs(tx, plain.goal_node_id, 700, '1 minute').then(() => undefined),
      async (tx) => {
        const id = await one<{ id: string }>(
          tx,
          `select public.create_board('남의 보드', 2027, '핵심', '[{"title": "영역", "actions": ["하나"]}]'::jsonb) as id`,
        );
        const cell = await one<{ id: string }>(
          tx,
          `select id from public.cells where board_id = $1 and level = 'action'`,
          [id.id],
        );
        await tx.query(`select public.update_progress($1, 20)`, [cell.id]);
      },
    );
  });

  it('holds for the MCP path and for habit checks', async () => {
    await db.transaction(async (tx) => {
      await insertLogs(tx, plain.goal_node_id, 600, '5 minutes');
      await tx.exec('set local role service_role');
      await expect(
        tx.query(`select public.mcp_update_progress($1, $2, 30)`, [DEMO_USER, second.id]),
      ).rejects.toThrow(/too_many_progress_updates/);
      await tx.rollback();
    });
    await expect(
      prepared(
        DEMO_USER,
        (tx) => insertLogs(tx, plain.goal_node_id, 600, '5 minutes').then(() => undefined),
        async (tx) => {
          await setRepeat(tx, second.goal_node_id, { kind: 'daily' }, dateAt(-3));
          await setCheck(tx, second.goal_node_id, dateAt(-1));
        },
      ),
    ).rejects.toThrow(/too_many_progress_updates/);
  });
});

describe('habit guards', () => {
  it('refuses a check for a day that has not begun anywhere, and takes today (UTC+14)', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, dateAt(-7));
      await setCheck(tx, plain.goal_node_id, dateAt(0, 14));
      await setCheck(tx, plain.goal_node_id, dateAt(-1));
      expect(
        await rowsOf(tx, 'habit_checks', 'goal_node_id = $1', [plain.goal_node_id]),
      ).toHaveLength(2);
      await tx.query('savepoint s');
      await expect(setCheck(tx, plain.goal_node_id, dateAt(1, 14))).rejects.toThrow(
        /invalid_date: that day has not come yet/,
      );
      await tx.query('rollback to savepoint s');
      // Unchecking is never refused.
      await setCheck(tx, plain.goal_node_id, dateAt(1, 14), false);
    });
  });

  it('refuses a habit that would run longer than 5 years', async () => {
    // The seeded plan ends on 2027-12-31.
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, '2022-12-31'),
      ),
    ).rejects.toThrow(/habit_span_too_long/);
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, '0001-01-01'),
      ),
    ).rejects.toThrow(/habit_span_too_long/);
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, '2023-01-01');
      expect(
        await rowsOf(tx, 'goal_repeat_rules', 'goal_node_id = $1', [plain.goal_node_id]),
      ).toHaveLength(1);
    });
  });

  it('recalculates the habits of a board when its period changes', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      // 10 days so far, 2 of them done; the plan still ends on 2027-12-31.
      await setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, dateAt(-9));
      await setCheck(tx, plain.goal_node_id, dateAt(-1));
      await setCheck(tx, plain.goal_node_id, dateAt(-2));
      const before = await goalOf(tx, plain.goal_node_id);
      expect(before.progress_pct).toBe(1);
      const parentBefore = await goalOf(tx, before.parent_goal_id as string);

      // The plan now ends 10 days from now: 20 days planned, 2 done.
      await tx.query(`update public.boards set period_end = $1 where id = $2`, [
        dateAt(10),
        boardId,
      ]);
      const after = await goalOf(tx, plain.goal_node_id);
      expect(after).toMatchObject({ progress_pct: 10, status: 'in_progress' });
      const cell = (await rowsOf<Cell>(tx, 'cells', 'id = $1', [plain.id]))[0] as Cell;
      expect(cell.progress_pct).toBe(10);
      const parentAfter = await goalOf(tx, before.parent_goal_id as string);
      expect(parentAfter.progress_pct).toBeGreaterThan(parentBefore.progress_pct);

      // Renaming the board recalculates nothing and is never refused.
      await tx.query(`update public.boards set title = '새 이름' where id = $1`, [boardId]);

      // A period that would stretch a habit past 5 years is refused as a whole.
      await tx.query('savepoint s');
      await expect(
        tx.query(`update public.boards set year = 2040, period_end = null where id = $1`, [
          boardId,
        ]),
      ).rejects.toThrow(/habit_span_too_long/);
      await tx.query('rollback to savepoint s');
      expect((await goalOf(tx, plain.goal_node_id)).progress_pct).toBe(10);
    });
  });

  it('tells an AI agent why a habit cannot be set through update_progress', async () => {
    const habit = await one<{ id: string }>(
      db,
      `select c.id from public.cells c
       join public.goal_repeat_rules r on r.goal_node_id = c.goal_node_id
       where c.board_id = $1 limit 1`,
      [boardId],
    );
    const refusal = asRole(db, 'service_role', null, (tx) =>
      tx.query(`select public.mcp_update_progress($1, $2, 50)`, [DEMO_USER, habit.id]),
    );
    await expect(refusal).rejects.toThrow(/^habit_progress_locked: this goal is a repeating habit/);
    await expect(refusal).rejects.toThrow(/daily checks the user makes in the app/);
    await expect(refusal).rejects.toThrow(/no tool can check a day yet/);
  });
});

describe('duplicate_board with habits', () => {
  it('copies the rule in force as the only version, starting at the copy, without checks', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      // `plain` gets two versions: daily now, twice a week from next month on.
      await setRepeat(tx, plain.goal_node_id, { kind: 'daily' }, dateAt(-30));
      await setRepeat(
        tx,
        plain.goal_node_id,
        { kind: 'weekly_count', times_per_week: 2 },
        dateAt(30),
      );
      await setCheck(tx, plain.goal_node_id, dateAt(-1));
      const sourceRules = await rowsOf(tx, 'goal_repeat_rules', 'board_id = $1', [boardId]);
      expect(sourceRules).toHaveLength(5);

      const copy = await one<{ id: string }>(
        tx,
        `select public.duplicate_board($1, '복사본', null, false) as id`,
        [boardId],
      );
      const rules = await tx.query<{ title: string; kind: string; effective_from: string }>(
        `select g.title, r.kind, r.effective_from::text
         from public.goal_repeat_rules r join public.goal_nodes g on g.id = r.goal_node_id
         where r.board_id = $1 and g.board_id = $1 and r.user_id = $2
         order by g.title`,
        [copy.id, DEMO_USER],
      );
      // The copy starts today (UTC) or on the plan's first day, whichever is later.
      const start = [dateAt(0), '2027-01-01'].sort()[1];
      const byTitle = (a: { title: string }, b: { title: string }) => (a.title < b.title ? -1 : 1);
      expect([...rules.rows].sort(byTitle)).toEqual(
        [
          // Not started yet on the copy date: the first version.
          { title: '경제 뉴스 주 3회 읽기', kind: 'weekdays', effective_from: start },
          { title: '명상 주 3회', kind: 'weekly_count', effective_from: start },
          { title: '하루 20분 단어 공부', kind: 'daily', effective_from: start },
          // Two versions: the one in force today, not the future one.
          { title: plain.title, kind: 'daily', effective_from: start },
        ].sort(byTitle),
      );
      expect(await rowsOf(tx, 'habit_checks', 'board_id = $1', [copy.id])).toEqual([]);

      // Without checks the copied habits are at 0%, in the graph and on the board.
      const stale = await tx.query(
        `select 1 from public.goal_nodes g
         join public.cells c on c.goal_node_id = g.id
         where g.board_id = $1
           and exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = g.id)
           and (g.progress_pct, g.status, c.progress_pct) is distinct from (0, 'todo', 0)`,
        [copy.id],
      );
      expect(stale.rows).toEqual([]);
      // The source keeps its rules and checks.
      expect(await rowsOf(tx, 'goal_repeat_rules', 'board_id = $1', [boardId])).toEqual(
        sourceRules,
      );
    });
  });

  it('still refuses a copy at the board limit', async () => {
    await expect(
      asUser(db, DEMO_USER, async (tx) => {
        const count = await one<{ n: number }>(tx, `select count(*)::int as n from public.boards`);
        for (let i = count.n; i < 50; i += 1) {
          await tx.query(`select public.create_board($1, 2027, '핵심')`, [`b${i}`]);
        }
        await tx.query(`select public.duplicate_board($1, '하나 더', null, true)`, [boardId]);
      }),
    ).rejects.toThrow(/too_many_boards/);
  });
});

describe('goal_last_progress_logs (the home reads history in bounded steps)', () => {
  const place = async (tx: Transaction) => {
    const rows: [string, number, number, string, boolean, string | null, boolean | null][] = [
      [plain.goal_node_id, 0, 10, '5 days', false, null, null],
      [plain.goal_node_id, 10, 30, '3 days', false, null, null],
      // Newer, but not a change: an undo and a note-only row.
      [plain.goal_node_id, 30, 10, '2 days', true, null, null],
      [plain.goal_node_id, 10, 10, '1 day', false, null, null],
      // After the cut-off.
      [plain.goal_node_id, 10, 50, '1 minute', false, null, null],
      // A habit check counts even when the rounded value did not move; an uncheck does not.
      [second.goal_node_id, 1, 1, '4 days', false, '2026-12-01', true],
      [second.goal_node_id, 1, 1, '3 days', false, '2026-12-01', false],
    ];
    for (const [goalId, previous, next, age, undo, habitDate, habitChecked] of rows) {
      await tx.query(
        `insert into public.progress_logs
           (goal_node_id, previous_pct, new_pct, source, logged_at, is_undo, habit_date, habit_checked)
         values ($1, $2, $3, 'web', now() - $4::interval, $5, $6::date, $7)`,
        [goalId, previous, next, age, undo, habitDate, habitChecked],
      );
    }
  };
  const read = (tx: Transaction) =>
    tx.query<ProgressLog>(
      `select * from public.goal_last_progress_logs($1, now() - interval '12 hours')
       where goal_node_id in ($2, $3)`,
      [boardId, plain.goal_node_id, second.goal_node_id],
    );

  it('returns one row per goal: its latest real change before the given time', async () => {
    const result = await prepared(DEMO_USER, place, read);
    expect(
      result.rows
        .map((row) => [row.goal_node_id, row.previous_pct, row.new_pct, row.habit_checked])
        .sort(),
    ).toEqual(
      [
        [plain.goal_node_id, 10, 30, null],
        [second.goal_node_id, 1, 1, true],
      ].sort(),
    );
    // Never more rows than the board has goals, however long the history is.
    const all = await prepared(DEMO_USER, place, (tx) =>
      tx.query<{ n: number; goals: number }>(
        `select count(*)::int as n, count(distinct goal_node_id)::int as goals
         from public.goal_last_progress_logs($1, now())`,
        [boardId],
      ),
    );
    expect(all.rows[0]!.n).toBe(all.rows[0]!.goals);
    expect(all.rows[0]!.n).toBeLessThanOrEqual(73);
  });

  it('shows nothing of another user, and nothing to a visitor', async () => {
    expect((await prepared(OTHER_USER, place, read)).rows).toEqual([]);
    await expect(
      asRole(db, 'anon', null, (tx) =>
        tx.query(`select * from public.goal_last_progress_logs($1, now())`, [boardId]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
