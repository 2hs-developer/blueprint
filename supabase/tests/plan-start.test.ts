import {
  addDays,
  buildGoalTree,
  computeProgress,
  habitPeriod,
  habitProgress,
  progressOptionsFor,
  startPlanInput,
} from '@blueprint/core';
import {
  PlanStartSchema,
  TERMS_VERSION,
  type Board,
  type GoalNode,
  type GoalRepeatRule,
  type HabitCheck,
  type PlanDraft,
  type RepeatRuleInput,
  type StartPlanInput,
} from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  asRole,
  asUser,
  countOf,
  createDatabase,
  DEMO_USER,
  one,
  OTHER_USER,
  rowsOf,
} from './helpers.js';

// 20261226001000 and 001100: the plan before it starts, starting it once, and
// starting and stopping its items. Two calls at the same moment are not
// covered: PGlite has one connection.

const LINE = '내년엔 몸 좀 챙기고 싶어';
const ID = '11111111-1111-4111-8111-111111111111';

let db: PGlite;
/** The day the tests run on: the server compares early checks with its clock. */
let today: string;
const day = (n: number) => addDays(today, n);

beforeAll(async () => {
  db = await createDatabase({ seed: false });
  await db.query('insert into auth.users (id, email) values ($1, $2)', [DEMO_USER, 'demo@x.local']);
  await db.query(
    'insert into public.profiles (user_id, agreed_at, agreed_version) values ($1, now(), $2)',
    [DEMO_USER, TERMS_VERSION],
  );
  today = (await one<{ d: string }>(db, `select (now() at time zone 'utc')::date::text as d`)).d;
});

const item = (id: string, title: string, repeat: RepeatRuleInput | null = null) => ({
  id,
  title,
  repeat,
  time_of_day: 'any' as const,
  due_date: null as string | null,
  ask: false,
});
const DRAFT: PlanDraft = {
  wish: '몸을 챙기기',
  end_day: null,
  starters: ['0-0', '0-1', '1-0'],
  areas: [
    {
      title: '몸',
      items: [
        { ...item('0-0', '물 한 잔', { kind: 'daily' }), time_of_day: 'morning' },
        item('0-1', '산책', { kind: 'weekly_count', times_per_week: 3 }),
      ],
    },
    {
      title: '여행',
      items: [{ ...item('1-0', '여권 만들기'), due_date: '2099-01-01' }, item('1-1', '짐 싸기')],
    },
  ],
};

function plan(rest: Partial<StartPlanInput> = {}, picks = DRAFT.starters): StartPlanInput {
  return {
    ...startPlanInput({
      draft: DRAFT,
      picks,
      title: '계획',
      line: LINE,
      view_type: 'task_list',
      start_day: day(1),
      end_day: day(20),
    }),
    ...rest,
  };
}

const start = async (tx: Transaction, input: unknown = plan(), id: string | null = ID) =>
  (
    await one<{ r: { board_id: string; repeated: boolean } }>(
      tx,
      'select public.start_plan($1::jsonb, $2) as r',
      [JSON.stringify(input), id],
    )
  ).r;
const goalNamed = async (tx: Transaction, title: string) =>
  (await rowsOf<GoalNode>(tx, 'goal_nodes', 'title = $1', [title]))[0]!;
const check = (tx: Transaction, goal: string, date: string, checked = true) =>
  tx.query(`select public.set_habit_check($1, $2, $3, 'web')`, [goal, date, checked]);
const update = (tx: Transaction, goal: string, fields: unknown) =>
  tx.query('select public.update_item($1, $2::jsonb)', [goal, JSON.stringify(fields)]);
const rulesOf = (tx: Transaction, goal: string) =>
  rowsOf<GoalRepeatRule>(tx, 'goal_repeat_rules', 'goal_node_id = $1 order by effective_from', [
    goal,
  ]);

async function refused(tx: Transaction, act: () => Promise<unknown>): Promise<string> {
  await tx.exec('savepoint attempt');
  try {
    await act();
  } catch (error) {
    await tx.exec('rollback to savepoint attempt');
    return (error as Error).message;
  }
  throw new Error('not refused');
}

/** Every stored percentage is the one packages/core computes. */
async function sameAsCore(tx: Transaction): Promise<void> {
  const [board] = await rowsOf<Board>(tx, 'boards');
  const goals = await rowsOf<GoalNode>(tx, 'goal_nodes');
  for (const goal of goals) {
    const rules = await rulesOf(tx, goal.id);
    const checks = await rowsOf<HabitCheck>(tx, 'habit_checks', 'goal_node_id = $1', [goal.id]);
    const period = habitPeriod(rules, board!);
    if (!period) continue;
    const dates = checks.map((row) => row.check_date);
    expect(goal.progress_pct, goal.title).toBe(habitProgress(rules, period, dates).progress_pct);
  }
  const computed = computeProgress(buildGoalTree(goals), progressOptionsFor(board!));
  for (const goal of goals) {
    expect(goal.progress_pct, goal.title).toBe(computed.get(goal.id)!.progress_pct);
  }
}

// ---------------------------------------------------------------------------

type Begin = { result: string; make_id?: string; last_ask?: boolean };
const service = <T>(fn: (tx: Transaction) => Promise<T>) => asRole(db, 'service_role', null, fn);
const begin = async (tx: Transaction, line = LINE, agreed = true, limit = 10, year = 2027) =>
  (
    await one<{ r: Begin }>(tx, 'select public.plan_make_begin($1, $2, $5, $3, $4) as r', [
      DEMO_USER,
      line,
      agreed,
      limit,
      year,
    ])
  ).r;
const end = async (tx: Transaction, id: string, result: string, draft: PlanDraft | null = null) =>
  (
    await one<{ r: boolean }>(
      tx,
      'select public.plan_make_end($1, $2, $3, $4::jsonb, $5::jsonb) as r',
      [
        DEMO_USER,
        id,
        result,
        draft && JSON.stringify(draft),
        JSON.stringify(draft?.starters ?? []),
      ],
    )
  ).r;
const stored = async (tx: Transaction) => (await rowsOf(tx, 'plan_starts'))[0];

describe('making a plan', () => {
  it('keeps the line, then the draft, and asks the AI once', async () => {
    await service(async (tx) => {
      const first = await begin(tx);
      expect(first).toMatchObject({ result: 'go', last_ask: false });
      expect((await begin(tx)).result).toBe('making');
      expect(PlanStartSchema.parse(await stored(tx))).toMatchObject({
        line: LINE,
        making: 'making',
        draft: null,
      });
      expect(await end(tx, first.make_id!, 'ready', DRAFT)).toBe(true);
      expect(PlanStartSchema.parse(await stored(tx))).toMatchObject({
        making: 'ready',
        picks: DRAFT.starters,
        draft: { ...DRAFT, line: LINE },
      });
      expect((await begin(tx)).result).toBe('ready');
      expect(await countOf(tx, 'ai_draft_requests')).toBe(1);
    });
  });

  it('keeps the draft shown while a new one is made or fails', async () => {
    await service(async (tx) => {
      await end(tx, (await begin(tx)).make_id!, 'ready', DRAFT);
      const { change_id } = PlanStartSchema.parse(await stored(tx));
      const next = await begin(tx, '이직 준비 위주로');
      expect(await stored(tx)).toMatchObject({ making: 'making', draft: { line: LINE } });
      await end(tx, next.make_id!, 'failed');
      expect(await stored(tx)).toMatchObject({
        making: 'failed',
        fails: 1,
        line: '이직 준비 위주로',
        draft: { line: LINE },
        change_id,
      });
      // Back to the first words: nothing is made again.
      expect((await begin(tx)).result).toBe('ready');
      expect(await countOf(tx, 'ai_draft_requests')).toBe(2);
    });
  });

  it('makes another draft for another year, also after that failed once', async () => {
    await service(async (tx) => {
      await end(tx, (await begin(tx)).make_id!, 'ready', DRAFT);
      const other = await begin(tx, LINE, true, 10, 2028);
      expect(other.result).toBe('go');
      await end(tx, other.make_id!, 'failed');
      expect((await begin(tx, LINE, true, 10, 2028)).result).toBe('go');
      expect((await begin(tx)).result).toBe('ready');
      expect(await stored(tx)).toMatchObject({ year: 2027, making: 'ready' });
      expect(await countOf(tx, 'ai_draft_requests')).toBe(3);
    });
  });

  it('asks nothing again when the owner saved the draft without its line', async () => {
    await service(async (tx) => {
      await end(tx, (await begin(tx)).make_id!, 'ready', DRAFT);
      await tx.exec(`set local role authenticated`);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [DEMO_USER]);
      const direct = () => tx.query(`update public.plan_starts set draft_line = 'x'`);
      expect(await refused(tx, direct)).toMatch(/permission denied/);
      await tx.query('update public.plan_starts set draft = $1', [JSON.stringify(DRAFT)]);
      await tx.exec(`set local role service_role`);
      expect((await begin(tx)).result).toBe('ready');
      expect(await countOf(tx, 'ai_draft_requests')).toBe(1);
      expect(await stored(tx)).toMatchObject({ draft: { wish: DRAFT.wish } });
    });
  });

  it('drops an answer that a later line has overtaken', async () => {
    await service(async (tx) => {
      const old = await begin(tx);
      await begin(tx, '다른 이야기');
      expect(await end(tx, old.make_id!, 'ready', DRAFT)).toBe(false);
      expect(await stored(tx)).toMatchObject({ line: '다른 이야기', draft: null });
    });
  });

  it('starts over when nobody finished within a minute', async () => {
    await service(async (tx) => {
      await begin(tx);
      await tx.query(`update public.plan_starts set making_since = now() - interval '61 seconds'`);
      expect((await begin(tx)).result).toBe('go');
    });
  });

  it('asks what is meant once', async () => {
    await service(async (tx) => {
      await end(tx, (await begin(tx)).make_id!, 'unclear');
      expect(await begin(tx)).toMatchObject({ result: 'go', last_ask: true });
    });
  });

  it('refuses without agreement and keeps nothing', async () => {
    await service(async (tx) => {
      // The caller's word (p_agreed) and an agreement to another text do not count.
      for (const version of [null, '2026-01-01', '9999-12-31']) {
        await tx.query('update public.profiles set agreed_version = $1', [version]);
        for (const said of [false, true]) {
          expect(await begin(tx, LINE, said)).toEqual({ result: 'no_consent' });
        }
      }
      await tx.exec('delete from public.profiles');
      expect(await begin(tx)).toEqual({ result: 'no_consent' });
      expect(await countOf(tx, 'plan_starts')).toBe(0);
      expect(await countOf(tx, 'ai_draft_requests')).toBe(0);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [DEMO_USER]);
      await tx.query('select public.agree_to_terms($1)', [TERMS_VERSION]);
      expect((await begin(tx, LINE, false)).result).toBe('go');
    });
  });

  it('keeps the line when the day’s number is used up', async () => {
    await service(async (tx) => {
      await begin(tx, LINE, true, 1);
      expect(await begin(tx, '다른 이야기', true, 1)).toEqual({ result: 'limited' });
      expect(await stored(tx)).toMatchObject({ line: '다른 이야기', making: 'limited' });
    });
  });

  it('does not keep words that need a person', async () => {
    await service(async (tx) => {
      await end(tx, (await begin(tx)).make_id!, 'care');
      expect(await countOf(tx, 'plan_starts')).toBe(0);
    });
  });

  it('is for the server only', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      expect(await refused(tx, () => begin(tx))).toMatch(/permission denied/);
      expect(await refused(tx, () => end(tx, ID, 'failed'))).toMatch(/permission denied/);
    });
  });
});

describe('who can see and change the store', () => {
  const asOwner = async (tx: Transaction, sql: string) => {
    await tx.exec('reset role');
    await tx.exec(sql);
    await tx.exec('set local role authenticated');
  };
  const fill = (tx: Transaction, age = '0 days') =>
    asOwner(
      tx,
      `alter table public.plan_starts disable trigger plan_starts_set_updated_at;
       insert into public.plan_starts (user_id, line, year, updated_at)
       values ('${DEMO_USER}', '비밀', 2027, now() - interval '${age}');
       alter table public.plan_starts enable trigger plan_starts_set_updated_at;`,
    );

  it('nobody but its owner', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      await fill(tx);
      expect(await countOf(tx, 'plan_starts')).toBe(0);
      expect((await tx.query(`update public.plan_starts set picks = '["x"]'`)).affectedRows).toBe(
        0,
      );
      expect((await tx.query('delete from public.plan_starts')).affectedRows).toBe(0);
    });
    await asRole(db, 'anon', null, async (tx) => {
      expect(await refused(tx, () => countOf(tx, 'plan_starts'))).toMatch(/permission denied/);
    });
  });

  it('the owner reads it, edits draft and picks only, and deletes it', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await fill(tx);
      const edit = await tx.query(`update public.plan_starts set draft = '{}', picks = '["a"]'`);
      expect(edit.affectedRows).toBe(1);
      for (const column of [`line = 'x'`, `making = 'ready'`, `change_id = gen_random_uuid()`]) {
        const act = () => tx.query(`update public.plan_starts set ${column}`);
        expect(await refused(tx, act), column).toMatch(/permission denied/);
      }
      const insert = () =>
        tx.query(`insert into public.plan_starts (user_id, line, year) values ($1, 'x', 2027)`, [
          DEMO_USER,
        ]);
      expect(await refused(tx, insert)).toMatch(/permission denied/);
      expect((await tx.query('delete from public.plan_starts')).affectedRows).toBe(1);
    });
  });

  it('nobody after 7 days, and the next step of anyone removes it', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await fill(tx, '8 days');
      expect(await countOf(tx, 'plan_starts')).toBe(0);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [OTHER_USER]);
      await tx.query('select public.agree_to_terms($1)', [TERMS_VERSION]);
      await start(tx);
      await tx.exec('reset role');
      expect(await countOf(tx, 'plan_starts')).toBe(0);
    });
    await asUser(db, DEMO_USER, async (tx) => {
      await fill(tx, '6 days');
      expect(await countOf(tx, 'plan_starts')).toBe(1);
    });
  });
});

describe('agreement', () => {
  it('knows the same current version in the database and in the code', async () => {
    const { v } = await one<{ v: string }>(db, 'select app.current_terms_version() as v');
    expect(v).toBe(TERMS_VERSION);
  });

  it('is written by the server only, for the current text, once', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.exec('reset role');
      await tx.exec(`update public.profiles set agreed_version = '2026-01-01',
        agreed_at = '2026-01-01', onboarded_at = null`);
      await tx.exec('set local role authenticated');
      const agree = async (version: string) =>
        (
          await one<{ p: { agreed_at: string; onboarded_at: string } }>(
            tx,
            'select to_jsonb(public.agree_to_terms($1)) as p',
            [version],
          )
        ).p;
      const first = await agree(TERMS_VERSION);
      expect(first.agreed_at > '2026-01-02').toBe(true);
      expect(first.onboarded_at).not.toBeNull();
      expect(await agree(TERMS_VERSION)).toMatchObject({ agreed_at: first.agreed_at });
      for (const other of [' ', '2026-01-01', '9999-12-31', `${TERMS_VERSION}x`]) {
        expect(await refused(tx, () => agree(other)), other).toMatch(/invalid_version/);
      }
      const act = () => tx.query('update public.profiles set agreed_at = now()');
      expect(await refused(tx, act)).toMatch(/permission denied/);
    });
    await asUser(db, OTHER_USER, async (tx) => {
      const forged = () =>
        tx.query('insert into public.profiles (user_id, agreed_at) values ($1, now())', [
          OTHER_USER,
        ]);
      expect(await refused(tx, forged)).toMatch(/permission denied/);
      // What the apps in production send.
      await tx.query(
        `insert into public.profiles (user_id, role, theme_mode, onboarded_at)
         values ($1, 'student', 'dark', now())`,
        [OTHER_USER],
      );
    });
  });
});

describe('start_plan', () => {
  it('makes the whole plan at once', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { board_id, repeated } = await start(tx);
      expect(repeated).toBe(false);
      const [board] = await rowsOf<Board>(tx, 'boards');
      expect(board).toMatchObject({ id: board_id, period_start: day(1), period_end: day(20) });
      expect(await goalNamed(tx, '몸을 챙기기')).toMatchObject({ level: 'core', memo: LINE });
      const water = await goalNamed(tx, '물 한 잔');
      expect(water).toMatchObject({ stage: 'doing', time_of_day: 'morning', target_date: null });
      expect(await rulesOf(tx, water.id)).toMatchObject([
        { kind: 'daily', effective_from: day(1), last_date: null },
      ]);
      // A due date never passes the end of the plan.
      expect(await goalNamed(tx, '여권 만들기')).toMatchObject({
        stage: 'doing',
        target_date: day(20),
      });
      expect(await goalNamed(tx, '짐 싸기')).toMatchObject({ stage: 'later', target_date: null });
      expect((await goalNamed(tx, '몸')).stage).toBeNull();
      const views = await rowsOf(tx, 'board_views', 'is_default');
      expect(views).toMatchObject([{ view_type: 'task_list' }]);
      await sameAsCore(tx);
    });
  });

  it('needs the current terms; older plans and create_board do not', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const make = () =>
        tx.query(`select public.create_board('옛 계획', 2027, '핵심', '[{"title":"영역"}]')`);
      expect(await refused(tx, () => start(tx))).toMatch(/^no_consent/);
      await make();
      for (const version of ['2026-01-01', '9999-12-31']) {
        await tx.exec('reset role');
        await tx.query(
          `insert into public.profiles (user_id, agreed_at, agreed_version) values ($1, now(), $2)
           on conflict (user_id) do update set agreed_version = $2`,
          [OTHER_USER, version],
        );
        await tx.exec('set local role authenticated');
        expect(await refused(tx, () => start(tx)), version).toMatch(/^no_consent/);
      }
      await make();
      expect(await countOf(tx, 'boards')).toBe(2);
      await tx.exec('set local role service_role');
      await tx.query(`select public.mcp_create_board($1, '에이전트', 2027, '핵심', '[]')`, [
        OTHER_USER,
      ]);
      await tx.exec('set local role authenticated');
      await tx.query('select public.agree_to_terms($1)', [TERMS_VERSION]);
      const made = await start(tx);
      // The text changed since: a lost answer still finds its plan.
      await tx.exec('reset role');
      await tx.exec(`update public.profiles set agreed_version = '2026-01-01'`);
      await tx.exec('set local role authenticated');
      expect(await start(tx)).toEqual({ ...made, repeated: true });
    });
  });

  it('called twice makes one plan, also with other picks', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const first = await start(tx);
      expect(await start(tx, plan({}, ['1-1']))).toEqual({
        board_id: first.board_id,
        repeated: true,
      });
      expect(await countOf(tx, 'boards')).toBe(1);
      expect((await goalNamed(tx, '짐 싸기')).stage).toBe('later');
    });
  });

  it('removes the stored draft it was made from, and no other', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.exec('reset role');
      await tx.query(
        `insert into public.plan_starts (user_id, line, year, change_id)
         values ($1, 'a', 2027, $3), ($2, 'b', 2027, $3)`,
        [DEMO_USER, OTHER_USER, ID],
      );
      await tx.exec('set local role authenticated');
      await start(tx);
      expect(await countOf(tx, 'plan_starts')).toBe(0);
      await tx.exec('reset role');
      expect(await rowsOf(tx, 'plan_starts')).toMatchObject([{ user_id: OTHER_USER }]);
    });
  });

  it('refuses what it cannot make and leaves nothing behind', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const bad: [unknown, RegExp][] = [
        [null, /invalid_plan/],
        [{}, /invalid_plan/],
        [{ ...plan(), areas: [{ title: '몸' }] }, /invalid_plan/],
        [{ ...plan(), areas: [{ title: '몸', items: ['걷기'] }] }, /invalid_plan/],
        [plan({}, []), /nothing_picked/],
        [plan({ end_day: day(0) }), /invalid_date/],
        [plan({ end_day: '2099-01-01' }), /invalid_date/],
        [plan({ start_day: '2027-02-30' }), /invalid_date/],
        [plan({ title: ' ', wish: '' }), /title/],
      ];
      for (const [input, message] of bad) {
        expect(await refused(tx, () => start(tx, input))).toMatch(message);
      }
      expect(await refused(tx, () => start(tx, plan(), null))).toMatch(/invalid_plan/);
      expect(await countOf(tx, 'boards')).toBe(0);
    });
    await asRole(db, 'anon', null, async (tx) => {
      expect(await refused(tx, () => start(tx))).toMatch(/permission denied/);
    });
  });

  it('takes a plan written by hand: no wish, no words, no stored row', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx, plan({ wish: '', line: null }));
      expect(await goalNamed(tx, '계획')).toMatchObject({ level: 'core', memo: null });
    });
  });
});

describe('checks before the start day', () => {
  it('count as one more time, can be taken back, and match packages/core', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      for (const title of ['물 한 잔', '산책']) {
        const { id } = await goalNamed(tx, title);
        await check(tx, id, today);
        expect((await goalNamed(tx, title)).progress_pct, title).toBeGreaterThan(0);
        await sameAsCore(tx);
        await check(tx, id, today, false);
        expect((await goalNamed(tx, title)).progress_pct).toBe(0);
      }
    });
  });

  it('are refused before the plan was made and on older plans', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const { id } = await goalNamed(tx, '물 한 잔');
      expect(await refused(tx, () => check(tx, id, day(-3)))).toMatch(/invalid_date/);
      await tx.query(
        `select public.create_board('옛 계획', 2027, '핵심', '[{"title":"영역","actions":["옛 습관"]}]')`,
      );
      const old = await goalNamed(tx, '옛 습관');
      await tx.query(`select public.set_goal_repeat($1, '{"kind":"daily"}', $2)`, [old.id, day(1)]);
      expect(await refused(tx, () => check(tx, old.id, today))).toMatch(/invalid_date/);
    });
  });
});

describe('starting and stopping an item', () => {
  /** A plan that began ten days ago, with checks on its first two days. */
  async function running(tx: Transaction) {
    await start(tx, plan({ start_day: day(-10), end_day: day(9) }));
    const { id } = await goalNamed(tx, '물 한 잔');
    await check(tx, id, day(-10));
    await check(tx, id, day(-9));
    return id;
  }

  it('stopping keeps days, repeat and percentage; days between are not misses', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const id = await running(tx);
      expect((await goalNamed(tx, '물 한 잔')).progress_pct).toBe(10); // 2 of 20
      await update(tx, id, { stage: 'later', from: day(-8) });
      expect(await goalNamed(tx, '물 한 잔')).toMatchObject({ stage: 'later', progress_pct: 10 });
      expect(await rulesOf(tx, id)).toMatchObject([{ last_date: day(-9) }]);
      expect(await refused(tx, () => check(tx, id, day(-5)))).toMatch(/invalid_date/);
      await sameAsCore(tx);

      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([
        { effective_from: day(-10), last_date: day(-9) },
        { effective_from: today, last_date: null, kind: 'daily' },
      ]);
      // 2 of 2 + 10 days.
      expect(await goalNamed(tx, '물 한 잔')).toMatchObject({ stage: 'doing', progress_pct: 17 });
      expect(await countOf(tx, 'habit_checks')).toBe(2);
      await check(tx, id, today);
      await sameAsCore(tx);
    });
  });

  it('stopping and starting on the same day changes nothing', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const id = await running(tx);
      const before = await rulesOf(tx, id);
      await check(tx, id, today);
      await update(tx, id, { stage: 'later', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([{ last_date: today }]);
      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toEqual(before);
      await sameAsCore(tx);
    });
  });

  it('a waiting habit begins on the day it is started, not before the plan', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx, plan({ start_day: day(-10), end_day: day(9) }, ['1-0']));
      const { id } = await goalNamed(tx, '산책');
      expect(await refused(tx, () => update(tx, id, { stage: 'doing' }))).toMatch(/invalid_date/);
      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([{ effective_from: today, last_date: null }]);
      await sameAsCore(tx);
    });
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx, plan({}, ['1-0']));
      const { id } = await goalNamed(tx, '산책');
      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([{ effective_from: day(1) }]);
    });
  });

  it('stopped before the first day with an early check, then started again', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const { id } = await goalNamed(tx, '물 한 잔');
      await check(tx, id, today);
      await update(tx, id, { stage: 'later', from: today });
      expect((await goalNamed(tx, '물 한 잔')).status).toBe('in_progress');
      await sameAsCore(tx);
      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([{ effective_from: day(1), last_date: null }]);
      await sameAsCore(tx);
    });
  });

  const setRepeat = (tx: Transaction, id: string, rule: string | null, from: string) =>
    tx.query('select public.set_goal_repeat($1, $2, $3)', [id, rule, from]);

  it('changing the repeat before the start keeps the days done early', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const { id } = await goalNamed(tx, '물 한 잔');
      await check(tx, id, today);
      const before = (await goalNamed(tx, '물 한 잔')).progress_pct;
      expect(before).toBeGreaterThan(0);
      await setRepeat(tx, id, '{"kind":"weekly_count","times_per_week":7}', today);
      expect(await rulesOf(tx, id)).toMatchObject([
        { kind: 'weekly_count', effective_from: day(1) },
      ]);
      expect((await goalNamed(tx, '물 한 잔')).progress_pct).toBe(before);
      await sameAsCore(tx);
    });
  });

  it('days checked after the stop date count after a restart, and after off and on', async () => {
    for (const how of ['stop', 'off'] as const) {
      await asUser(db, DEMO_USER, async (tx) => {
        const id = await running(tx);
        for (const n of [-5, -4, -3, -2]) await check(tx, id, day(n));
        if (how === 'stop') {
          await update(tx, id, { stage: 'later', from: day(-3) });
          await update(tx, id, { stage: 'doing', from: today });
        } else {
          await setRepeat(tx, id, null, day(-3));
          await setRepeat(tx, id, '{"kind":"daily"}', today);
        }
        expect(await rulesOf(tx, id), how).toMatchObject([
          { effective_from: day(-10), last_date: day(-2) },
          { effective_from: today, last_date: null },
        ]);
        // 6 of 9 + 10 days.
        expect((await goalNamed(tx, '물 한 잔')).progress_pct, how).toBe(32);
        await sameAsCore(tx);
      });
    }
  });

  it('a restart begins today, also when a new repeat was to follow later', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const id = await running(tx);
      await setRepeat(tx, id, '{"kind":"weekly_count","times_per_week":5}', day(5));
      await update(tx, id, { stage: 'later', from: day(-2) });
      await update(tx, id, { stage: 'doing', from: today });
      expect(await rulesOf(tx, id)).toMatchObject([
        { kind: 'daily', effective_from: day(-10), last_date: day(-3) },
        { kind: 'weekly_count', effective_from: today, last_date: null },
      ]);
      await check(tx, id, today);
      expect(await countOf(tx, 'habit_checks')).toBe(3);
      await sameAsCore(tx);
    });
  });

  it('a stopped item stays stopped when its repeat is changed', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const id = await running(tx);
      await update(tx, id, { stage: 'later', from: day(-8) });
      await tx.query(
        `select public.set_goal_repeat($1, '{"kind":"weekly_count","times_per_week":2}', $2)`,
        [id, today],
      );
      expect((await rulesOf(tx, id)).at(-1)).toMatchObject({ last_date: day(-1) });
      await sameAsCore(tx);
    });
  });

  it('sets the time of day, and something done once needs no date', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const { id } = await goalNamed(tx, '짐 싸기');
      await update(tx, id, { stage: 'doing', time_of_day: 'evening' });
      expect(await goalNamed(tx, '짐 싸기')).toMatchObject({
        stage: 'doing',
        time_of_day: 'evening',
      });
      await update(tx, id, { time_of_day: 'any' });
      expect(await goalNamed(tx, '짐 싸기')).toMatchObject({ stage: 'doing', time_of_day: 'any' });
    });
  });

  it('refuses other fields, areas, and other people’s items', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const { id } = await goalNamed(tx, '짐 싸기');
      for (const fields of [{ stage: 'done' }, { stage: null }, { title: 'x' }, [], null]) {
        expect(await refused(tx, () => update(tx, id, fields))).toMatch(/invalid_item/);
      }
      const area = await goalNamed(tx, '몸');
      expect(await refused(tx, () => update(tx, area.id, { stage: 'later' }))).toMatch(
        /invalid_item/,
      );
      const direct = () => tx.query(`update public.goal_nodes set stage = 'later'`);
      expect(await refused(tx, direct)).toMatch(/permission denied/);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [OTHER_USER]);
      expect(await refused(tx, () => update(tx, id, { stage: 'later' }))).toMatch(/goal_not_found/);
    });
  });
});

describe('plans and callers from before', () => {
  const old = (tx: Transaction) =>
    tx.query(
      `select public.create_board('옛 계획', 2026, '핵심',
         '[{"title":"영역","actions":["읽기","걷기","쓰기"]}]')`,
    );

  it('keep eight slots, no stage and no start day', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await old(tx);
      const read = await goalNamed(tx, '읽기');
      expect(read).toMatchObject({ stage: null, time_of_day: 'any' });
      await tx.query(
        `select public.update_progress((select id from public.cells where title = '읽기'), 100)`,
      );
      expect((await goalNamed(tx, '영역')).progress_pct).toBe(13); // 100 / 8
      await sameAsCore(tx);
    });
  });

  it('sort their items the first time one is chosen', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await old(tx);
      const walk = await goalNamed(tx, '걷기');
      await tx.query(`select public.set_goal_repeat($1, '{"kind":"daily"}', $2)`, [
        walk.id,
        day(-2),
      ]);
      await update(tx, (await goalNamed(tx, '쓰기')).id, { stage: 'doing' });
      expect((await goalNamed(tx, '걷기')).stage).toBe('doing');
      expect((await goalNamed(tx, '쓰기')).stage).toBe('doing');
      expect((await goalNamed(tx, '읽기')).stage).toBe('later');
    });
  });

  it('turning a repeat off clears it for the caller, and the days count again later', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await old(tx);
      const { id } = await goalNamed(tx, '걷기');
      const repeat = (rule: string | null, from: string | null) =>
        tx.query('select public.set_goal_repeat($1, $2, $3)', [id, rule, from]);
      await repeat('{"kind":"daily"}', day(-5));
      await check(tx, id, day(-5));
      // The old call: no rule, no date.
      await repeat(null, null);
      expect(await rulesOf(tx, id)).toEqual([]);
      await tx.query(
        `select public.update_progress((select id from public.cells where title = '걷기'), 50)`,
      );
      expect((await goalNamed(tx, '걷기')).progress_pct).toBe(50);
      await repeat('{"kind":"weekly_count","times_per_week":2}', day(2));
      expect(await rulesOf(tx, id)).toMatchObject([
        { kind: 'daily', effective_from: day(-5), last_date: day(-1) },
        { kind: 'weekly_count', effective_from: day(2), last_date: null },
      ]);
      expect((await goalNamed(tx, '걷기')).past_repeats).toBeNull();
      await sameAsCore(tx);
    });
  });

  it('a copied plan keeps stages and times, and starts on its own day', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { board_id } = await start(tx);
      const { id } = await one<{ id: string }>(
        tx,
        `select public.duplicate_board($1, '사본', 2030, true) as id`,
        [board_id],
      );
      const [copy] = await rowsOf<Board>(tx, 'boards', 'id = $1', [id]);
      expect(copy!.period_start).toBe('2030-01-01');
      const goals = await rowsOf<GoalNode>(tx, 'goal_nodes', 'board_id = $1', [id]);
      expect(goals.find((goal) => goal.title === '물 한 잔')).toMatchObject({
        stage: 'doing',
        time_of_day: 'morning',
      });
    });
  });
});
