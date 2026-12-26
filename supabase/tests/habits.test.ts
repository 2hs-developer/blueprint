import {
  computeProgress,
  buildGoalTree,
  habitPeriod,
  habitProgress,
  habitStreak,
} from '@blueprint/core';
import {
  GoalRepeatRuleSchema,
  HabitCheckSchema,
  ProgressLogSchema,
  type Board,
  type Cell,
  type GoalNode,
  type GoalRepeatRule,
  type HabitCheck,
  type ProgressLog,
} from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER, rowsOf } from './helpers.js';

// Habits (issue #10): repeat rules, per-date checks, calculated progress.
// 2027-01-04 is a Monday; the seeded board is a 2027 plan, so a habit's
// period ends on 2027-12-31.

let db: PGlite;
let board: Board;
let cells: Cell[];

const cellByTitle = (title: string) => cells.find((cell) => cell.title === title) as Cell;
const goalIdOf = (title: string) => cellByTitle(title).goal_node_id;

const goalOf = (tx: Transaction | PGlite, id: string) =>
  rowsOf<GoalNode>(tx, 'goal_nodes', 'id = $1', [id]).then((rows) => rows[0] as GoalNode);

async function setRepeat(tx: Transaction, goalId: string, rule: unknown, from: string | null) {
  const row = await one<{ goal: GoalNode }>(
    tx,
    `select to_jsonb(public.set_goal_repeat($1, $2::jsonb, $3::date, 'web')) as goal`,
    [goalId, JSON.stringify(rule), from],
  );
  return row.goal;
}

async function setCheck(
  tx: Transaction,
  goalId: string,
  date: string,
  checked = true,
  source = 'app',
) {
  const row = await one<{ goal: GoalNode }>(
    tx,
    `select to_jsonb(public.set_habit_check($1, $2::date, $3, $4)) as goal`,
    [goalId, date, checked, source],
  );
  return row.goal;
}

const rulesOf = (tx: Transaction | PGlite, goalId: string) =>
  rowsOf<GoalRepeatRule>(tx, 'goal_repeat_rules', 'goal_node_id = $1', [goalId]);
const checksOf = (tx: Transaction | PGlite, goalId: string) =>
  rowsOf<HabitCheck>(tx, 'habit_checks', 'goal_node_id = $1', [goalId]);
const habitLogsOf = (tx: Transaction | PGlite, goalId: string) =>
  rowsOf<ProgressLog>(tx, 'progress_logs', 'goal_node_id = $1 and habit_date is not null', [
    goalId,
  ]);

/** The stored value must be what packages/core computes from the same rows. */
async function expectSameAsCore(tx: Transaction | PGlite, goalId: string) {
  const [goal, rules, checks] = await Promise.all([
    goalOf(tx, goalId),
    rulesOf(tx, goalId),
    checksOf(tx, goalId),
  ]);
  const period = habitPeriod(rules, board)!;
  const expected = habitProgress(
    rules,
    period,
    checks.map((check) => check.check_date),
  );
  expect({ progress_pct: goal.progress_pct, status: goal.status }).toEqual({
    progress_pct: expected.progress_pct,
    status: expected.status,
  });
  if (tx === db) {
    // Only the server role may call the implementation directly.
    const counts = await one(tx, `select planned, done from app.habit_counts($1)`, [goalId]);
    expect(counts).toEqual({ planned: expected.planned, done: expected.done });
  }
  return expected;
}

beforeAll(async () => {
  db = await createDatabase();
  // These tests use dates of the 2027 plan. The real clock's upper bound for
  // a check (not later than today in UTC+14) is tested in integration.test.ts.
  await db.exec(
    `create or replace function app.latest_check_date() returns date
     language sql stable set search_path = '' as $$ select date '2099-12-31' $$`,
  );
  board = (await rowsOf<Board>(db, 'boards', `title = '2027 나의 청사진'`))[0] as Board;
  cells = await rowsOf<Cell>(db, 'cells', 'board_id = $1', [board.id]);
});

describe('seeded habits', () => {
  it('parse with the shared schemas and store what packages/core computes', async () => {
    const rules = await rowsOf<GoalRepeatRule>(db, 'goal_repeat_rules');
    expect(rules.map((rule) => rule.kind).sort()).toEqual(['daily', 'weekdays', 'weekly_count']);
    for (const rule of rules) expect(GoalRepeatRuleSchema.strict().parse(rule)).toEqual(rule);
    for (const check of await rowsOf(db, 'habit_checks')) HabitCheckSchema.strict().parse(check);
    for (const log of await rowsOf(db, 'progress_logs')) ProgressLogSchema.strict().parse(log);

    // Daily from 1 Jan: 365 planned, 3 done -> 0.82% -> 1.
    expect(await expectSameAsCore(db, goalIdOf('하루 20분 단어 공부'))).toMatchObject({
      planned: 365,
      done: 3,
      progress_pct: 1,
    });
    // Mon, Wed, Fri from Fri 1 Jan: 52 Mondays + 52 Wednesdays + 53 Fridays, 1 done.
    expect(await expectSameAsCore(db, goalIdOf('경제 뉴스 주 3회 읽기'))).toMatchObject({
      planned: 157,
      done: 1,
      progress_pct: 1,
    });
    // 3 a week from Mon 4 Jan: 51 full weeks x 3 + the last week (27-31 Dec) x 3.
    expect(await expectSameAsCore(db, goalIdOf('명상 주 3회'))).toMatchObject({
      planned: 156,
      done: 2,
      progress_pct: 1,
    });
  });

  it('keeps parents equal to the average packages/core computes', async () => {
    const nodes = await rowsOf<GoalNode>(db, 'goal_nodes', 'board_id = $1', [board.id]);
    const computed = computeProgress(buildGoalTree(nodes));
    for (const node of nodes) {
      expect(node.progress_pct, node.title).toBe(computed.get(node.id)!.progress_pct);
      expect(node.status, node.title).toBe(computed.get(node.id)!.status);
    }
  });
});

describe('row level security', () => {
  it('another user reads no rules or checks and cannot write through the functions', async () => {
    const goalId = goalIdOf('명상 주 3회');
    await asUser(db, OTHER_USER, async (tx) => {
      expect(await rowsOf(tx, 'goal_repeat_rules')).toEqual([]);
      expect(await rowsOf(tx, 'habit_checks')).toEqual([]);
    });
    await expect(
      asUser(db, OTHER_USER, (tx) => setCheck(tx, goalId, '2027-01-07')),
    ).rejects.toThrow(/goal_not_found/);
    await expect(
      asUser(db, OTHER_USER, (tx) => setCheck(tx, goalId, '2027-01-04', false)),
    ).rejects.toThrow(/goal_not_found/);
    await expect(
      asUser(db, OTHER_USER, (tx) => setRepeat(tx, goalId, { kind: 'daily' }, '2027-01-04')),
    ).rejects.toThrow(/goal_not_found/);
    await expect(asUser(db, OTHER_USER, (tx) => setRepeat(tx, goalId, null, null))).rejects.toThrow(
      /goal_not_found/,
    );
    expect(await checksOf(db, goalId)).toHaveLength(2);
    expect(await rulesOf(db, goalId)).toHaveLength(1);
  });

  it('nobody writes the tables directly, and visitors cannot call the functions', async () => {
    const goalId = goalIdOf('명상 주 3회');
    const writes: [string, unknown[]][] = [
      [
        `insert into public.habit_checks (user_id, board_id, goal_node_id, check_date, source)
         values ($1, $2, $3, '2027-02-01', 'app')`,
        [DEMO_USER, board.id, goalId],
      ],
      [`delete from public.habit_checks where goal_node_id = $1`, [goalId]],
      [
        `update public.habit_checks set check_date = '2027-03-01' where goal_node_id = $1`,
        [goalId],
      ],
      [
        `insert into public.goal_repeat_rules (user_id, board_id, goal_node_id, effective_from, kind)
         values ($1, $2, $3, '2027-02-01', 'daily')`,
        [DEMO_USER, board.id, goalId],
      ],
      [`delete from public.goal_repeat_rules where goal_node_id = $1`, [goalId]],
      [`update public.goal_repeat_rules set kind = 'daily' where goal_node_id = $1`, [goalId]],
    ];
    for (const [sql, params] of writes) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(sql, params)),
        sql,
      ).rejects.toThrow(/permission denied/);
    }
    const calls = [
      `select public.set_habit_check('${goalId}', '2027-01-07')`,
      `select public.set_goal_repeat('${goalId}', '{"kind":"daily"}', '2027-01-07')`,
      `select app.set_habit_check('${DEMO_USER}', '${goalId}', '2027-01-07', true, 'app')`,
      `select app.set_goal_repeat('${DEMO_USER}', '${goalId}', null, null, 'app')`,
      `select * from app.habit_counts('${goalId}')`,
    ];
    for (const sql of calls) {
      await expect(
        asRole(db, 'anon', null, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow(/permission denied/);
    }
    // A signed-in user reaches the implementation only through the public functions.
    await expect(asUser(db, OTHER_USER, (tx) => tx.query(calls[2]!))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('the mcp source is reserved for the MCP server', async () => {
    const goalId = goalIdOf('명상 주 3회');
    await expect(
      asUser(db, DEMO_USER, (tx) => setCheck(tx, goalId, '2027-01-07', true, 'mcp')),
    ).rejects.toThrow(/invalid_source/);
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        tx.query(`select public.set_goal_repeat($1, '{"kind":"daily"}', '2027-01-07', 'mcp')`, [
          goalId,
        ]),
      ),
    ).rejects.toThrow(/invalid_source/);
  });
});

describe('set_goal_repeat', () => {
  it('turns a goal into a habit: the typed-in value gives way to the checks, and it is logged', async () => {
    const cell = cellByTitle('감사 일기 쓰기');
    expect(cell.progress_pct).toBeGreaterThan(0);
    await asUser(db, DEMO_USER, async (tx) => {
      const before = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.progress_logs where goal_node_id = $1`,
        [cell.goal_node_id],
      );
      const goal = await setRepeat(tx, cell.goal_node_id, { kind: 'daily' }, '2027-01-04');
      expect(goal).toMatchObject({ progress_pct: 0, status: 'todo', updated_by: 'user' });
      const stored = (await rowsOf<Cell>(tx, 'cells', 'id = $1', [cell.id]))[0]!;
      expect(stored).toMatchObject({ progress_pct: 0, status: 'todo' });
      const logs = await rowsOf<ProgressLog>(tx, 'progress_logs', 'goal_node_id = $1', [
        cell.goal_node_id,
      ]);
      expect(logs).toHaveLength(before.n + 1);
      expect(
        logs.find((log) => log.new_pct === 0 && log.previous_pct === cell.progress_pct),
      ).toMatchObject({
        source: 'web',
        habit_date: null,
        habit_checked: null,
        cell_id: cell.id,
      });
      const rules = await rulesOf(tx, cell.goal_node_id);
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        effective_from: '2027-01-04',
        kind: 'daily',
        weekdays: null,
        times_per_week: null,
        user_id: DEMO_USER,
        board_id: board.id,
      });
    });
  });

  it('stores weekdays sorted and unique, and replaces the version of the same date', async () => {
    const goalId = goalIdOf('감사 일기 쓰기');
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, goalId, { kind: 'weekdays', weekdays: [5, 1, 3, 1] }, '2027-01-04');
      await setRepeat(tx, goalId, { kind: 'weekdays', weekdays: [7, 6] }, '2027-01-04');
      const rules = await rulesOf(tx, goalId);
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({ kind: 'weekdays', weekdays: [6, 7], times_per_week: null });
    });
  });

  it('keeps earlier versions when the rule changes, and drops later ones', async () => {
    const goalId = goalIdOf('감사 일기 쓰기');
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, goalId, { kind: 'daily' }, '2027-01-04');
      await setRepeat(tx, goalId, { kind: 'weekly_count', times_per_week: 2 }, '2027-02-01');
      await setRepeat(tx, goalId, { kind: 'weekdays', weekdays: [1] }, '2027-03-01');
      const kinds = async () =>
        (await rulesOf(tx, goalId))
          .sort((a, b) => a.effective_from.localeCompare(b.effective_from))
          .map((rule) => `${rule.effective_from} ${rule.kind}`);
      expect(await kinds()).toEqual([
        '2027-01-04 daily',
        '2027-02-01 weekly_count',
        '2027-03-01 weekdays',
      ]);
      await setRepeat(tx, goalId, { kind: 'weekly_count', times_per_week: 5 }, '2027-01-18');
      expect(await kinds()).toEqual(['2027-01-04 daily', '2027-01-18 weekly_count']);
    });
  });

  it('clears the rule: the goal keeps its value, takes direct input again, checks stay', async () => {
    const cell = cellByTitle('명상 주 3회');
    await asUser(db, DEMO_USER, async (tx) => {
      const goal = await setRepeat(tx, cell.goal_node_id, null, null);
      expect(goal.progress_pct).toBe(1);
      expect(await rulesOf(tx, cell.goal_node_id)).toEqual([]);
      expect(await checksOf(tx, cell.goal_node_id)).toHaveLength(2);
      await expect(setCheck(tx, cell.goal_node_id, '2027-01-07')).rejects.toThrow(/not_a_habit/);
    });
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, cell.goal_node_id, null, null);
      await tx.query(`select public.update_progress($1, 40)`, [cell.id]);
      expect((await goalOf(tx, cell.goal_node_id)).progress_pct).toBe(40);
    });
  });

  it('rejects bad rules, a missing date and goals that have goals under them', async () => {
    const goalId = goalIdOf('감사 일기 쓰기');
    const bad: [unknown, string | null, RegExp][] = [
      [{ kind: 'monthly' }, '2027-01-04', /invalid_repeat/],
      [{}, '2027-01-04', /invalid_repeat/],
      [[], '2027-01-04', /invalid_repeat/],
      [{ kind: 'daily', every: 2 }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekdays' }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekdays', weekdays: [] }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekdays', weekdays: [0] }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekdays', weekdays: [8] }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekdays', weekdays: ['mon'] }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekly_count' }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekly_count', times_per_week: 0 }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekly_count', times_per_week: 8 }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekly_count', times_per_week: 2.5 }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'weekly_count', times_per_week: '3' }, '2027-01-04', /invalid_repeat/],
      [{ kind: 'daily' }, null, /invalid_date/],
    ];
    for (const [rule, from, error] of bad) {
      await expect(
        asUser(db, DEMO_USER, (tx) => setRepeat(tx, goalId, rule, from)),
        JSON.stringify(rule),
      ).rejects.toThrow(error);
    }
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        setRepeat(tx, goalIdOf('마음 돌봄'), { kind: 'daily' }, '2027-01-04'),
      ),
    ).rejects.toThrow(/derived_progress_locked/);
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        setRepeat(tx, '00000000-0000-4000-8000-00000000abcd', { kind: 'daily' }, '2027-01-04'),
      ),
    ).rejects.toThrow(/goal_not_found/);
  });
});

describe('set_habit_check', () => {
  it('is idempotent per goal and date, and logs each real check or uncheck once', async () => {
    const cell = cellByTitle('명상 주 3회');
    const goalId = cell.goal_node_id;
    await asUser(db, DEMO_USER, async (tx) => {
      expect(await habitLogsOf(tx, goalId)).toHaveLength(2);

      await setCheck(tx, goalId, '2027-01-08', true, 'widget');
      await setCheck(tx, goalId, '2027-01-08', true, 'web');
      await setCheck(tx, goalId, '2027-01-08');
      const checks = await checksOf(tx, goalId);
      expect(checks.map((check) => check.check_date).sort()).toEqual([
        '2027-01-04',
        '2027-01-06',
        '2027-01-08',
      ]);
      expect(checks.find((check) => check.check_date === '2027-01-08')!.source).toBe('widget');
      let logs = await habitLogsOf(tx, goalId);
      expect(logs).toHaveLength(3);
      // 3 of 156 = 1.9% -> 2. The log is written even when the value does not move.
      expect(logs.find((log) => log.habit_date === '2027-01-08')).toMatchObject({
        habit_checked: true,
        source: 'widget',
        previous_pct: 1,
        new_pct: 2,
        cell_id: cell.id,
        delta_note: null,
      });

      await setCheck(tx, goalId, '2027-01-08', false, 'web');
      await setCheck(tx, goalId, '2027-01-08', false, 'web');
      await setCheck(tx, goalId, '2027-03-03', false);
      expect(await checksOf(tx, goalId)).toHaveLength(2);
      logs = await habitLogsOf(tx, goalId);
      expect(logs).toHaveLength(4);
      expect(logs.filter((log) => log.habit_date === '2027-01-08' && !log.habit_checked)).toEqual([
        expect.objectContaining({ source: 'web', previous_pct: 2, new_pct: 1 }),
      ]);
      await expectSameAsCore(tx, goalId);
    });
  });

  it('logs a check whose rounded value stays the same', async () => {
    const goalId = goalIdOf('하루 20분 단어 공부');
    await asUser(db, DEMO_USER, async (tx) => {
      const goal = await setCheck(tx, goalId, '2027-01-05');
      // 4 of 365 = 1.1% -> still 1.
      expect(goal.progress_pct).toBe(1);
      const logs = await habitLogsOf(tx, goalId);
      expect(logs.find((log) => log.habit_date === '2027-01-05')).toMatchObject({
        previous_pct: 1,
        new_pct: 1,
        habit_checked: true,
      });
    });
  });

  it('recalculates the goal, its cell and its parents, like packages/core', async () => {
    const cell = cellByTitle('하루 20분 단어 공부');
    await asUser(db, DEMO_USER, async (tx) => {
      for (let day = 5; day <= 31; day += 1) {
        await setCheck(tx, cell.goal_node_id, `2027-01-${String(day).padStart(2, '0')}`);
      }
      // 3 + 27 = 30 of 365 = 8.2% -> 8.
      const expected = await expectSameAsCore(tx, cell.goal_node_id);
      expect(expected).toMatchObject({ planned: 365, done: 30, progress_pct: 8 });
      const stored = (await rowsOf<Cell>(tx, 'cells', 'id = $1', [cell.id]))[0]!;
      expect(stored).toMatchObject({ progress_pct: 8, status: 'in_progress' });

      const nodes = await rowsOf<GoalNode>(tx, 'goal_nodes', 'board_id = $1', [board.id]);
      const computed = computeProgress(buildGoalTree(nodes));
      for (const node of nodes) {
        expect(node.progress_pct, node.title).toBe(computed.get(node.id)!.progress_pct);
      }
      const derivedLogs = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.progress_logs l
         join public.goal_nodes g on g.id = l.goal_node_id
         where g.board_id = $1 and g.level <> 'action'`,
        [board.id],
      );
      expect(derivedLogs.n).toBe(0);

      const checks = (await checksOf(tx, cell.goal_node_id)).map((check) => check.check_date);
      const rules = await rulesOf(tx, cell.goal_node_id);
      // 3 Jan was missed, so the run is 4..31 Jan.
      expect(habitStreak(rules, habitPeriod(rules, board)!, checks, '2027-01-31')).toEqual({
        current: 28,
        best: 28,
        unit: 'day',
      });
    });
  });

  it('reaches 100% and done only when every occurrence is checked', async () => {
    const cell = cellByTitle('감사 일기 쓰기');
    await asUser(db, DEMO_USER, async (tx) => {
      // A plan that ends on Sunday 10 Jan: one week, Mon-Sun, twice.
      await tx.exec(`set local role postgres`);
      await tx.query(`update public.boards set period_end = '2027-01-10' where id = $1`, [
        board.id,
      ]);
      await tx.exec(`set local role authenticated`);
      await setRepeat(
        tx,
        cell.goal_node_id,
        { kind: 'weekly_count', times_per_week: 2 },
        '2027-01-04',
      );
      expect((await setCheck(tx, cell.goal_node_id, '2027-01-05')).progress_pct).toBe(50);
      await expect(setCheck(tx, cell.goal_node_id, '2027-01-11')).rejects.toThrow(/invalid_date/);
    });
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.exec(`set local role postgres`);
      await tx.query(`update public.boards set period_end = '2027-01-10' where id = $1`, [
        board.id,
      ]);
      await tx.exec(`set local role authenticated`);
      await setRepeat(
        tx,
        cell.goal_node_id,
        { kind: 'weekly_count', times_per_week: 2 },
        '2027-01-04',
      );
      await setCheck(tx, cell.goal_node_id, '2027-01-05');
      const done = await setCheck(tx, cell.goal_node_id, '2027-01-07');
      expect(done).toMatchObject({ progress_pct: 100, status: 'done' });
      // A third check in the same week adds nothing.
      expect(await setCheck(tx, cell.goal_node_id, '2027-01-09')).toMatchObject({
        progress_pct: 100,
      });
      const back = await setCheck(tx, cell.goal_node_id, '2027-01-09', false);
      expect(back).toMatchObject({ progress_pct: 100, status: 'done' });
      expect(await setCheck(tx, cell.goal_node_id, '2027-01-07', false)).toMatchObject({
        progress_pct: 50,
        status: 'in_progress',
      });
    });
  });

  it('accepts only dates inside the period and, for a weekday rule, the chosen weekdays', async () => {
    const news = goalIdOf('경제 뉴스 주 3회 읽기');
    const words = goalIdOf('하루 20분 단어 공부');
    const attempts: [string, string][] = [
      [news, '2027-01-05'], // a Tuesday; the rule is Mon, Wed, Fri
      [news, '2026-12-31'], // before the rule started
      [words, '2026-12-31'],
      [words, '2028-01-01'], // after the plan
    ];
    for (const [goalId, date] of attempts) {
      await expect(
        asUser(db, DEMO_USER, (tx) => setCheck(tx, goalId, date)),
        date,
      ).rejects.toThrow(/invalid_date/);
    }
    await asUser(db, DEMO_USER, async (tx) => {
      // 2 of 157 = 1.3% -> 1; a single check already shows as 1%.
      expect(await setCheck(tx, news, '2027-01-08')).toMatchObject({
        progress_pct: 1,
        status: 'in_progress',
      });
      expect((await setCheck(tx, words, '2027-12-31')).progress_pct).toBe(1);
    });
    await expect(
      asUser(db, DEMO_USER, (tx) => setCheck(tx, goalIdOf('책 24권 읽기'), '2027-01-07')),
    ).rejects.toThrow(/not_a_habit/);
  });

  it('counts each week under the rule that applied then when the rule changes', async () => {
    const goalId = goalIdOf('명상 주 3회');
    await asUser(db, DEMO_USER, async (tx) => {
      // 3 a week for Mon 4 - Sun 17 Jan, then every Mon, Wed, Fri from Mon 18 Jan.
      await setCheck(tx, goalId, '2027-01-08');
      await setCheck(tx, goalId, '2027-01-12');
      await setRepeat(tx, goalId, { kind: 'weekdays', weekdays: [1, 3, 5] }, '2027-01-18');
      await setCheck(tx, goalId, '2027-01-18');
      await setCheck(tx, goalId, '2027-01-20');
      const expected = await expectSameAsCore(tx, goalId);
      // Planned: 2 weeks x 3 + Mon/Wed/Fri of 18 Jan - 31 Dec (50 + 50 + 50) = 156.
      // Done: week 1 = 3, week 2 = 1, then 2.
      expect(expected).toMatchObject({ planned: 156, done: 6, progress_pct: 4 });
      // A check kept from before the change, on a day the new rule does not schedule,
      // stays as history and can still be undone.
      await setRepeat(tx, goalId, { kind: 'weekdays', weekdays: [2] }, '2027-01-11');
      expect((await expectSameAsCore(tx, goalId)).done).toBe(3 + 1);
      await setCheck(tx, goalId, '2027-01-18', false);
      await expectSameAsCore(tx, goalId);
    });
  });
});

describe('a habit is never typed in', () => {
  it('update_progress refuses a habit goal for the apps and for the MCP tool', async () => {
    const cell = cellByTitle('명상 주 3회');
    await expect(
      asUser(db, DEMO_USER, (tx) => tx.query(`select public.update_progress($1, 100)`, [cell.id])),
    ).rejects.toThrow(/habit_progress_locked/);
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        tx.query(`select public.update_progress($1, null, 'done')`, [cell.id]),
      ),
    ).rejects.toThrow(/habit_progress_locked/);
    await expect(
      asRole(db, 'service_role', null, (tx) =>
        tx.query(`select public.mcp_update_progress($1, $2, 100)`, [DEMO_USER, cell.id]),
      ),
    ).rejects.toThrow(/habit_progress_locked/);
    // Someone else's habit looks like any cell they cannot see.
    await expect(
      asUser(db, OTHER_USER, (tx) => tx.query(`select public.update_progress($1, 100)`, [cell.id])),
    ).rejects.toThrow(/cell_not_found/);
    expect((await goalOf(db, cell.goal_node_id)).progress_pct).toBe(1);
  });

  it('other goals keep taking direct input, through the same functions', async () => {
    const cell = cellByTitle('책 24권 읽기');
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(`select public.update_progress($1, 70, null, '14권째')`, [cell.id]);
      expect((await goalOf(tx, cell.goal_node_id)).progress_pct).toBe(70);
    });
    await asRole(db, 'service_role', null, async (tx) => {
      await tx.query(`select public.mcp_update_progress($1, $2, 80)`, [DEMO_USER, cell.id]);
      expect((await goalOf(tx, cell.goal_node_id)).progress_pct).toBe(80);
    });
  });

  it('a goal that gets a goal under it stops being a habit and is averaged instead', async () => {
    const side = (await rowsOf<Board>(db, 'boards', `title = '2027 사이드 프로젝트'`))[0] as Board;
    const sub = (
      await rowsOf<Cell>(db, 'cells', `board_id = $1 and title = '출시 준비'`, [side.id])
    )[0]!;
    await asUser(db, DEMO_USER, async (tx) => {
      await setRepeat(tx, sub.goal_node_id, { kind: 'daily' }, '2027-01-04');
      await setCheck(tx, sub.goal_node_id, '2027-01-04');
      expect(await rulesOf(tx, sub.goal_node_id)).toHaveLength(1);
      await tx.query(
        `select public.upsert_cell($1, '{"title":"스토어 등록"}', null, 'action', $2, 0)`,
        [side.id, sub.id],
      );
      expect(await rulesOf(tx, sub.goal_node_id)).toEqual([]);
      expect(await checksOf(tx, sub.goal_node_id)).toHaveLength(1);
      expect(await goalOf(tx, sub.goal_node_id)).toMatchObject({ progress_pct: 0, status: 'todo' });
    });
  });

  it('deleting the goal or the board removes its rules and checks', async () => {
    const cell = cellByTitle('명상 주 3회');
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(`select public.delete_cell($1)`, [cell.id]);
      expect(await rulesOf(tx, cell.goal_node_id)).toEqual([]);
      expect(await checksOf(tx, cell.goal_node_id)).toEqual([]);
      await tx.query(`delete from public.boards where id = $1`, [board.id]);
      expect(await rowsOf(tx, 'goal_repeat_rules')).toEqual([]);
      expect(await rowsOf(tx, 'habit_checks')).toEqual([]);
    });
  });
});
