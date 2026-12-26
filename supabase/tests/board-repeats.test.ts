import {
  pickTodayGoals,
  repeatFromTitle,
  summarizeActivity,
  summarizeHabits,
} from '@blueprint/core';
import type {
  Board,
  GoalNode,
  GoalRepeatRule,
  HabitCheck,
  ProgressLog,
} from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, rowsOf } from './helpers.js';

// 20261226000800: a board and the repeats of its actions are made together.
// Two calls at the same moment are not covered: PGlite has one connection.
// The lock is the one of 20261226000700, checked live.

const ID = '11111111-1111-4111-8111-111111111111';
// Past dates: the server refuses checks for days that have not come yet.
const DAY1 = '2026-12-01';
const DAY2 = '2026-12-02';
const SUBS = [
  { title: '쉬기' },
  {
    title: '운동',
    actions: ['10km 완주하기', '매일 스트레칭하기', '주 3회 달리기', '운동화 사기'],
  },
];
const DAILY = { sub: 1, action: 1, rule: { kind: 'daily' } };
const WEEKLY = { sub: 1, action: 2, rule: { kind: 'weekly_count', times_per_week: 3 } };

let db: PGlite;
beforeAll(async () => {
  db = await createDatabase({ seed: false });
  await db.query('insert into auth.users (id, email) values ($1, $2)', [DEMO_USER, 'demo@x.local']);
});

interface Extra {
  repeats?: unknown;
  from?: string | null;
  subs?: unknown;
}

async function create(tx: Transaction, extra: Extra = {}): Promise<string> {
  const { repeats = [DAILY, WEEKLY], from = DAY1, subs = SUBS } = extra;
  const { id } = await one<{ id: string }>(
    tx,
    `select public.create_board('계획', 2026, '핵심', $1, p_change_id => $2,
       p_repeats => $3, p_repeats_from => $4) as id`,
    [JSON.stringify(subs), ID, JSON.stringify(repeats), from],
  );
  return id;
}

async function refused(tx: Transaction, extra: Extra): Promise<string> {
  await tx.exec('savepoint attempt');
  try {
    await create(tx, extra);
  } catch (error) {
    await tx.exec('rollback to savepoint attempt');
    return (error as Error).message;
  }
  throw new Error('not refused');
}

/** The home of a day, from the rows a client reads. */
async function home(tx: Transaction, today: string, limit?: number) {
  const [board] = await rowsOf<Board>(tx, 'boards');
  const goals = await rowsOf<GoalNode>(tx, 'goal_nodes');
  const rules = await rowsOf<GoalRepeatRule>(tx, 'goal_repeat_rules');
  const checks = await rowsOf<HabitCheck>(tx, 'habit_checks');
  const logs = await rowsOf<ProgressLog>(tx, 'progress_logs');
  // The tests run on another day than the plan: put the logs on their day.
  const dated = logs.map((log) => ({ ...log, logged_at: `${log.habit_date}T03:00:00Z` }));
  return pickTodayGoals({
    goals,
    activity: summarizeActivity(dated, today, 540),
    today,
    utcOffsetMinutes: 540,
    habits: summarizeHabits(rules, checks, board!, today),
    limit,
  });
}

describe('create_board with repeats', () => {
  it('saves the rules of the right actions from the given date, once', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const id = await create(tx);
      expect(await create(tx)).toBe(id);
      // A retry after midnight is the same request.
      expect(await create(tx, { from: DAY2 })).toBe(id);
      const { rows } = await tx.query(
        `select g.title, r.kind, r.times_per_week, r.effective_from::text as "from"
         from public.goal_repeat_rules r join public.goal_nodes g on g.id = r.goal_node_id
         order by g.title`,
      );
      expect(rows).toEqual([
        { title: '매일 스트레칭하기', kind: 'daily', times_per_week: null, from: DAY1 },
        { title: '주 3회 달리기', kind: 'weekly_count', times_per_week: 3, from: DAY1 },
      ]);
      expect(await rowsOf(tx, 'progress_logs')).toEqual([]);
      expect(await refused(tx, { repeats: [DAILY] })).toMatch(/^change_id_reused/);
    });
  });

  it('makes no board at all when one repeat is refused', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const bad: [Extra, RegExp][] = [
        [{ repeats: [DAILY, { ...WEEKLY, rule: { kind: 'hourly' } }] }, /^invalid_repeat:/],
        [{ repeats: [DAILY, { ...WEEKLY, rule: null }] }, /^invalid_repeats/],
        [{ repeats: [DAILY, { ...WEEKLY, action: 7 }] }, /^invalid_repeats/],
        [{ repeats: [DAILY, { ...WEEKLY, sub: 0 }] }, /^invalid_repeats/],
        [{ repeats: [DAILY, { ...WEEKLY, sub: 'x' }] }, /^invalid_repeats/],
        [{ repeats: DAILY }, /^invalid_repeats/],
        [{ from: null }, /^invalid_date/],
        [{ from: '2020-01-01' }, /^habit_span_too_long/],
      ];
      for (const [extra, message] of bad) {
        expect(await refused(tx, extra)).toMatch(message);
      }
      expect(await rowsOf(tx, 'boards')).toEqual([]);
      expect(await rowsOf(tx, 'goal_repeat_rules')).toEqual([]);
      // Nothing was recorded, so the id still works.
      await create(tx);
    });
  });

  it('makes a full board of 64 habits in one quick call', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const eight = Array.from({ length: 8 }, (_, index) => index);
      const subs = eight.map((sub) => ({
        title: `s${sub}`,
        actions: eight.map((a) => `${sub}${a}`),
      }));
      const repeats = eight.flatMap((sub) =>
        eight.map((action) => ({ sub, action, rule: { kind: 'daily' } })),
      );
      const start = performance.now();
      await create(tx, { subs, repeats, from: '2026-01-01' });
      expect(performance.now() - start).toBeLessThan(4000);
      expect(await rowsOf(tx, 'goal_repeat_rules')).toHaveLength(64);
    });
  });

  it('leaves calls without repeats alone, also those answered before the migration', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const args = `'계획', 2026, '핵심', '[{"title": "매일 걷기", "actions": ["매일 걷기"]}]'`;
      const id = (await one<{ id: string }>(tx, `select public.create_board(${args}) as id`)).id;
      expect(await rowsOf(tx, 'goal_repeat_rules')).toEqual([]);
      await tx.exec('reset role');
      await tx.query(
        `insert into app.applied_changes (user_id, change_id, request_hash, result)
         values ($1, $2, app.request_hash('create_board', jsonb_build_array(
           '계획', 2026, '핵심', '[{"title": "매일 걷기", "actions": ["매일 걷기"]}]'::jsonb,
           'mandalart')), jsonb_build_object('id', $3::uuid))`,
        [DEMO_USER, ID, id],
      );
      // The agent server's way in never reads repeats from titles.
      await tx.query(`select public.mcp_create_board($1, ${args})`, [DEMO_USER]);
      expect(await rowsOf(tx, 'goal_repeat_rules')).toEqual([]);
      await tx.exec('set local role authenticated');
      expect(
        (
          await one<{ id: string }>(
            tx,
            `select public.create_board(${args}, p_change_id => '${ID}') as id`,
          )
        ).id,
      ).toBe(id);
    });
    const { n } = await one<{ n: number }>(
      db,
      `select count(*)::int as n from pg_proc where proname = 'create_board'
         and pronamespace = 'public'::regnamespace`,
    );
    expect(n).toBe(1);
    await expect(
      asRole(db, 'anon', null, (tx) => tx.query(`select public.create_board('t', 2027, 'c')`)),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, DEMO_USER, (tx) =>
        tx.query(`select app.set_board_repeats(null, null, '[]', null)`),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('the first days of a drafted board', () => {
  it('treats the recognised goals as habits: check, undo, back the next day', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const repeats = SUBS.flatMap(({ actions = [] }, sub) =>
        actions.flatMap((title, action) => {
          const rule = repeatFromTitle(title);
          return rule ? [{ sub, action, rule }] : [];
        }),
      );
      expect(repeats).toEqual([DAILY, WEEKLY]);
      await create(tx, { repeats });
      const goals = await rowsOf<GoalNode>(tx, 'goal_nodes');
      const stretch = goals.find((goal) => goal.title === '매일 스트레칭하기')!;
      const pick = async (day: string) =>
        (await home(tx, day)).picks.find((item) => item.goal.id === stretch.id);
      const check = (day: string, on: boolean) =>
        tx.query(`select public.set_habit_check($1, $2, $3)`, [stretch.id, day, on]);

      expect(await pick(DAY1)).toMatchObject({
        reason: 'habit_due',
        habit: true,
        done_today: false,
      });
      // One tap cannot finish it.
      const cell = await one<{ id: string }>(
        tx,
        'select id from public.cells where goal_node_id = $1',
        [stretch.id],
      );
      await tx.exec('savepoint tap');
      await expect(
        tx.query(`select public.update_progress($1, null, 'done')`, [cell.id]),
      ).rejects.toThrow(/habit_progress_locked/);
      await tx.exec('rollback to savepoint tap');

      await check(DAY1, true);
      expect(await pick(DAY1)).toMatchObject({ done_today: true, goal: { progress_pct: 3 } });
      await check(DAY1, false);
      expect(await pick(DAY1)).toMatchObject({ done_today: false, goal: { progress_pct: 0 } });
      await check(DAY1, true);
      expect(await pick(DAY2)).toMatchObject({ habit: true, done_today: false });
    });
  });
});
