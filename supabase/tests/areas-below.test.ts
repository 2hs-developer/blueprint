import {
  addDays,
  addHandItems,
  buildGoalTree,
  computeProgress,
  progressOptionsFor,
  projectMandalart,
  readPlanLines,
  startPlanInput,
} from '@blueprint/core';
import {
  BELOW_BOARD_POSITION,
  PLAN_AREA_MAX,
  TERMS_VERSION,
  type Board,
  type GoalNode,
  type PlanDraft,
  type PlanItem,
  type StartPlanInput,
} from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER, rowsOf } from './helpers.js';

// 20261226001200: areas below the board (a full AI plan plus lines written by
// hand), and progress by goal id for items without a cell.

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

let db: PGlite;
let today: string;

beforeAll(async () => {
  db = await createDatabase({ seed: false });
  await db.query('insert into auth.users (id, email) values ($1, $2)', [DEMO_USER, 'demo@x.local']);
  await db.query(
    'insert into public.profiles (user_id, agreed_at, agreed_version) values ($1, now(), $2)',
    [DEMO_USER, TERMS_VERSION],
  );
  today = (await one<{ d: string }>(db, `select (now() at time zone 'utc')::date::text as d`)).d;
});

const item = (id: string, title: string): PlanItem => ({
  id,
  title,
  repeat: null,
  time_of_day: 'any',
  due_date: null,
  ask: false,
});
/** What the AI usually answers: eight areas of eight items. */
const FULL: PlanDraft = {
  wish: '몸을 챙기기',
  end_day: null,
  starters: ['0-0', '0-1', '1-0'],
  areas: Array.from({ length: 8 }, (_, a) => ({
    title: `영역 ${a}`,
    items: Array.from({ length: 8 }, (_, i) => item(`${a}-${i}`, `일 ${a}-${i}`)),
  })),
};

function added(text = '책 매일 읽기\n이사하기') {
  const lines = readPlanLines(text);
  const result = addHandItems(FULL, lines, (n) => `내가 적은 것 ${n}`, PLAN_AREA_MAX);
  if (!result) throw new Error('no room');
  return result;
}
const plan = (picks?: string[], text?: string): StartPlanInput => {
  const draft = added(text);
  return startPlanInput({
    draft,
    picks: picks ?? [...FULL.starters, ...draft.areas[8]!.items.map((row) => row.id)],
    title: '계획',
    line: null,
    view_type: 'mandalart',
    start_day: today,
    end_day: addDays(today, 20),
  });
};
const start = async (tx: Transaction, input: unknown = plan(), id = ID) =>
  (
    await one<{ r: { board_id: string; repeated: boolean } }>(
      tx,
      'select public.start_plan($1::jsonb, $2) as r',
      [JSON.stringify(input), id],
    )
  ).r;
const named = async (tx: Transaction, title: string) =>
  (await rowsOf<GoalNode>(tx, 'goal_nodes', 'title = $1', [title]))[0]!;
// Broken on purpose, so not StartPlanInput.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const idOf = (row: GoalNode) => row.id;
const progress = async (tx: Transaction, goal: string, args: string, params: unknown[] = []) =>
  (
    await one<{ r: GoalNode }>(
      tx,
      `select to_jsonb(public.update_item_progress($1, ${args})) as r`,
      [goal, ...params],
    )
  ).r;

async function refused(tx: Transaction, act: () => Promise<unknown>): Promise<string> {
  await tx.exec('savepoint attempt');
  try {
    await act();
  } catch (error) {
    await tx.exec('rollback to savepoint attempt');
    return (error as Error).message.split(':')[0]!;
  }
  throw new Error('not refused');
}

async function sameAsCore(tx: Transaction): Promise<void> {
  const [board] = await rowsOf<Board>(tx, 'boards');
  const goals = await rowsOf<GoalNode>(tx, 'goal_nodes');
  const computed = computeProgress(buildGoalTree(goals), progressOptionsFor(board!));
  for (const goal of goals) {
    expect(goal.progress_pct, goal.title).toBe(computed.get(goal.id)!.progress_pct);
  }
}

describe('starting a plan with more than eight areas', () => {
  it('keeps the 73 cells and puts the rest below them', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      expect(await start(tx)).toMatchObject({ repeated: false });
      const cells = await rowsOf<{ position_index: number }>(tx, 'cells');
      expect(cells).toHaveLength(73);
      expect(cells.every((cell) => cell.position_index <= 8)).toBe(true);
      const [board] = await rowsOf<Board>(tx, 'boards');
      const goals = await rowsOf<GoalNode>(tx, 'goal_nodes');
      expect(goals).toHaveLength(76);
      const map = projectMandalart(goals, {}, progressOptionsFor(board!));
      expect(map.more_areas.map((area) => area.actions.map((row) => row.title))).toEqual([
        [expect.stringContaining('책'), expect.stringContaining('이사')],
      ]);
      expect(map.more_areas[0]!.goal.position_index).toBe(BELOW_BOARD_POSITION);
      expect(map.more_areas[0]!.goal.by_hand).toBe(true);
      const areas = goals.filter((row) => row.level === 'sub' && row.position_index <= 8);
      expect(areas.map((row) => row.by_hand)).toEqual(Array(8).fill(false));
      const book = map.more_areas[0]!.actions[0]!;
      expect(book.stage).toBe('doing');
      expect(await rowsOf(tx, 'goal_repeat_rules', 'goal_node_id = $1', [book.id])).toMatchObject([
        { kind: 'daily', effective_from: today },
      ]);
      const again = await start(tx);
      expect(again).toEqual({ board_id: board!.id, repeated: true });
      expect(await rowsOf(tx, 'boards')).toHaveLength(1);
      await sameAsCore(tx);
    });
  });

  it('may start with nothing but what is below', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const own = added().areas[8]!.items.map((row) => row.id);
      await start(tx, plan(own.slice(0, 1)));
      const actions = await rowsOf<GoalNode>(tx, 'goal_nodes', `level = 'action'`);
      expect(actions.filter((row) => row.stage === 'doing')).toHaveLength(1);
      expect(actions.filter((row) => row.stage === 'later')).toHaveLength(65);
      expect(actions.find((row) => row.stage === 'doing')!.title).toContain('책');
    });
  });

  it('takes 64 items more, with due dates inside the plan', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const input = plan(undefined, Array.from({ length: 64 }, (_, n) => `할 것 ${n}`).join('\n'));
      expect(input.areas).toHaveLength(16);
      input.areas[15]!.items[7]!.due_date = '2099-01-01';
      await start(tx, input);
      const last = await named(tx, input.areas[15]!.items[7]!.title);
      expect(last.target_date).toBe(addDays(today, 20));
      expect(await rowsOf(tx, 'cells')).toHaveLength(73);
      expect(await rowsOf(tx, 'goal_nodes')).toHaveLength(145);
      await sameAsCore(tx);
    });
  });

  it('marks areas written by hand among the first eight too, and only when told', async () => {
    const small = plan();
    const input = { ...small, areas: [small.areas[0]!, small.areas[8]!] };
    const marks = (value: unknown) =>
      asUser(db, DEMO_USER, async (tx) => {
        await start(tx, value);
        const rows = await rowsOf<GoalNode>(
          tx,
          'goal_nodes',
          `level = 'sub' order by position_index`,
        );
        expect(await rowsOf(tx, 'goal_nodes', `level <> 'sub' and by_hand is not null`)).toEqual(
          [],
        );
        return rows.map((row) => row.by_hand);
      });
    expect(await marks(input)).toEqual([false, true]);
    const older = input.areas.map(({ title, items }) => ({ title, items }));
    expect(await marks({ ...input, areas: older })).toEqual([null, null]);
  });

  it('refuses what it cannot keep, and leaves nothing behind', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const attempt = (change: (input: Loose) => void) =>
        refused(tx, () => {
          const input = structuredClone(plan());
          change(input);
          return start(tx, input);
        });
      const below = (input: Loose) => input.areas[8];
      const row = (input: Loose) => below(input).items[0];
      expect(
        await attempt((input) => {
          input.areas = Array.from({ length: 17 }, () => below(input));
        }),
      ).toBe('too_many_sub_goals');
      expect(
        await attempt((input) => {
          below(input).items = Array.from({ length: 9 }, () => row(input));
        }),
      ).toBe('too_many_actions');
      expect(await attempt((input) => void (below(input).items = 'x'))).toBe('invalid_plan');
      expect(await attempt((input) => void (below(input).items = ['x']))).toBe('invalid_plan');
      expect(await attempt((input) => void (input.areas[8] = null))).toBe('invalid_plan');
      expect(await attempt((input) => void (below(input).by_hand = 'yes'))).toBe('invalid_plan');
      expect(
        await attempt((input) => {
          for (const area of input.areas.slice(0, 8)) area.items = [];
        }),
      ).toBe('invalid_plan');
      expect(await attempt((input) => void (row(input).time_of_day = 'noon'))).toBe('invalid_plan');
      expect(await attempt((input) => void (row(input).doing = 'yes'))).toBe('invalid_plan');
      expect(await attempt((input) => void (row(input).title = ' '))).toBe('title_required');
      expect(await attempt((input) => void (below(input).title = null))).toBe('title_required');
      expect(await attempt((input) => void (row(input).repeat = { kind: 'x' }))).toBe(
        'invalid_repeat',
      );
      expect(
        await attempt((input) => {
          row(input).repeat = null;
          row(input).due_date = 'soon';
        }),
      ).toBe('invalid_date');
      expect(
        await attempt((input) => {
          for (const area of input.areas) for (const one of area.items) one.doing = false;
        }),
      ).toBe('nothing_picked');
      expect(await rowsOf(tx, 'boards')).toEqual([]);
      expect(await rowsOf(tx, 'goal_nodes')).toEqual([]);
    });
  });
});

describe('items below the board', () => {
  it('are checked, stopped, started and finished like any other', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const goals = await rowsOf<GoalNode>(tx, 'goal_nodes', `level = 'action'`);
      const book = idOf(goals.find((row) => row.title.includes('책'))!);
      const move = idOf(goals.find((row) => row.title.includes('이사'))!);
      await tx.query(`select public.set_habit_check($1, $2, true, 'web')`, [book, today]);
      await sameAsCore(tx);
      const [checked] = await rowsOf<GoalNode>(tx, 'goal_nodes', 'id = $1', [book]);
      expect(checked!.progress_pct).toBeGreaterThan(0);
      for (const stage of ['later', 'doing']) {
        await tx.query('select public.update_item($1, $2::jsonb)', [
          move,
          JSON.stringify({ stage }),
        ]);
        expect((await rowsOf<GoalNode>(tx, 'goal_nodes', 'id = $1', [move]))[0]!.stage).toBe(stage);
      }
      const done = await progress(tx, move, `p_status => 'done', p_source => 'web'`);
      expect(done).toMatchObject({ id: move, status: 'done', progress_pct: 100 });
      const logs = await rowsOf(tx, 'progress_logs', 'goal_node_id = $1', [move]);
      expect(logs).toMatchObject([{ cell_id: null, previous_pct: 0, new_pct: 100, source: 'web' }]);
      await sameAsCore(tx);
    });
  });

  it('go along when the board is copied, and go when it is deleted', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { board_id } = await start(tx);
      await tx.query('select public.duplicate_board($1)', [board_id]);
      const below = () =>
        rowsOf<GoalNode>(tx, 'goal_nodes', 'position_index >= $1', [BELOW_BOARD_POSITION]);
      expect(await below()).toHaveLength(2);
      expect((await below()).map((row) => row.by_hand)).toEqual([true, true]);
      expect(await rowsOf(tx, 'cells')).toHaveLength(146);
      await tx.query('delete from public.boards where id = $1', [board_id]);
      expect(await below()).toHaveLength(1);
    });
  });
});

describe('update_item_progress', () => {
  it('does to a goal with a cell what update_progress does', async () => {
    const run = (sql: (tx: Transaction, goal: string) => Promise<unknown>) =>
      asUser(db, DEMO_USER, async (tx) => {
        await start(tx);
        await sql(tx, idOf(await named(tx, '일 1-0')));
        const rows = await rowsOf<GoalNode>(
          tx,
          'goal_nodes',
          'true order by position_index, title',
        );
        const cells = await rowsOf<GoalNode>(tx, 'cells', 'true order by position_index, title');
        const logs = await rowsOf(tx, 'progress_logs');
        return [
          [...rows, ...cells].map((row) => [row.title, row.status, row.progress_pct]),
          logs.map((row) => [row.previous_pct, row.new_pct, row.delta_note, row.cell_id !== null]),
        ];
      });
    for (const args of [
      `p_progress_pct => 40, p_note => '조금'`,
      `p_status => 'done'`,
      `p_status => 'in_progress'`,
      `p_progress_pct => 100`,
    ]) {
      const byGoal = await run((tx, goal) => progress(tx, goal, args));
      const byCell = await run((tx, goal) =>
        tx.query(
          `select public.update_progress((select id from public.cells where goal_node_id = $1), ${args})`,
          [goal],
        ),
      );
      expect(byGoal, args).toEqual(byCell);
    }
  });

  it('leaves the order of the refusals of update_progress as it was', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const code = (args: string) =>
        refused(tx, () => tx.query(`select public.update_progress($1, ${args})`, [ID2]));
      expect(await code(`p_note => 'x'`)).toBe('progress_required');
      expect(await code('p_progress_pct => 101')).toBe('invalid_progress');
      expect(await code(`p_status => 'x'`)).toBe('invalid_status');
      expect(await code(`p_status => 'done', p_source => 'x'`)).toBe('invalid_source');
      expect(await code(`p_status => 'done'`)).toBe('cell_not_found');
    });
  });

  it('applies one change id once and notices a change made elsewhere', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const [move] = await rowsOf<GoalNode>(tx, 'goal_nodes', `title like '이사%'`);
      const args = 'p_progress_pct => 30, p_change_id => $2, p_expected_pct => 0';
      const first = await progress(tx, move!.id, args, [ID2]);
      expect(await progress(tx, move!.id, args, [ID2])).toEqual(first);
      expect(await rowsOf(tx, 'progress_logs', 'goal_node_id = $1', [move!.id])).toHaveLength(1);
      expect(
        await refused(tx, () =>
          progress(tx, move!.id, 'p_progress_pct => 31, p_change_id => $2', [ID2]),
        ),
      ).toBe('change_id_reused');
      expect(
        await refused(tx, () =>
          progress(tx, move!.id, 'p_progress_pct => 50, p_expected_pct => 0'),
        ),
      ).toBe('progress_conflict');
      const undone = await progress(tx, move!.id, 'p_progress_pct => 0, p_is_undo => true');
      expect(undone.progress_pct).toBe(0);
    });
  });

  it('refuses habits, calculated goals and the source of the MCP server', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await start(tx);
      const [book] = await rowsOf<GoalNode>(tx, 'goal_nodes', `title like '책%'`);
      const [area] = await rowsOf<GoalNode>(tx, 'goal_nodes', 'position_index >= 100');
      const code = (goal: string, args: string) => refused(tx, () => progress(tx, goal, args));
      expect(await code(book!.id, `p_status => 'done'`)).toBe('habit_progress_locked');
      expect(await code(area!.id, `p_status => 'done'`)).toBe('derived_progress_locked');
      expect(await code(area!.id, `p_status => 'done', p_source => 'mcp'`)).toBe('invalid_source');
      expect(await code(area!.id, `p_note => 'x'`)).toBe('progress_required');
    });
  });

  it('gives nobody a goal of someone else, and nothing to a visitor', async () => {
    // Kept in the database: another person has to see that it exists.
    const kept = await db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [DEMO_USER]);
      await start(tx);
      return (await rowsOf<GoalNode>(tx, 'goal_nodes', `title like '이사%'`))[0]!.id;
    });
    for (const more of ['', ', p_expected_pct => 0', `, p_change_id => '${ID2}'`]) {
      await expect(
        asUser(db, OTHER_USER, (tx) => progress(tx, kept, `p_status => 'done'${more}`)),
      ).rejects.toThrow(/goal_not_found/);
      await expect(
        asRole(db, 'anon', null, (tx) => progress(tx, kept, `p_status => 'done'${more}`)),
      ).rejects.toThrow(/permission denied/);
    }
    for (const fn of [
      'start_plan_with_more',
      'mark_hand_areas',
      'set_item_progress',
      'assert_progress_input',
    ]) {
      const { n } = await one<{ n: number }>(
        db,
        `select count(*)::int as n from pg_proc p, lateral aclexplode(p.proacl) a
         where p.proname = $1 and a.grantee = 0`,
        [fn],
      );
      expect(n, fn).toBe(0);
    }
    expect((await rowsOf<GoalNode>(db, 'goal_nodes', 'id = $1', [kept]))[0]!.progress_pct).toBe(0);
  });
});
