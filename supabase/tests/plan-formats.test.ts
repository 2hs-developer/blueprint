import { goalsFromDraft, placementsFromCells, projectTaskList } from '@blueprint/core';
import { BoardViewSchema, PlanFormatSchema, ViewTypeSchema } from '@blueprint/shared-types';
import type { BoardView, Cell, GoalNode } from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER, rowsOf } from './helpers.js';

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase();
});

const SUB_GOALS = [
  { title: '운동', actions: ['달리기', '스트레칭'] },
  { title: '식사', actions: [] },
  { title: '수면', actions: ['일찍 자기'] },
];

async function create(tx: Transaction, viewType?: string): Promise<string> {
  const args = [JSON.stringify(SUB_GOALS), ...(viewType === undefined ? [] : [viewType])];
  const row = await one<{ id: string }>(
    tx,
    `select public.create_board('계획', 2027, '핵심', $1::jsonb${viewType === undefined ? '' : ', $2'}) as id`,
    args,
  );
  return row.id;
}

const switchTo = async (tx: Transaction, boardId: string, viewType: string | null) =>
  (
    await one<{ view: BoardView }>(
      tx,
      `select to_jsonb(v) as view from public.set_default_view($1, $2) v`,
      [boardId, viewType],
    )
  ).view;

const viewsOf = (tx: Transaction, boardId: string) =>
  rowsOf<BoardView>(tx, 'board_views', 'board_id = $1', [boardId]);

async function defaultsOf(tx: Transaction, boardId: string): Promise<string[]> {
  return (await viewsOf(tx, boardId)).filter((v) => v.is_default).map((v) => v.view_type);
}

/** Every goal, relation, cell, log, habit row and board as text, physical version included. */
async function goalData(tx: Transaction): Promise<string> {
  const parts: string[] = [];
  for (const table of [
    'boards',
    'goal_nodes',
    'goal_relations',
    'cells',
    'progress_logs',
    'goal_repeat_rules',
    'habit_checks',
  ]) {
    const { rows } = await tx.query<{ row: string }>(
      `select t.ctid::text || t.xmin::text || t::text as row from public.${table} t order by t.id`,
    );
    parts.push(table, ...rows.map((item) => item.row));
  }
  return parts.join('\n');
}

/** Expects a refusal and keeps the transaction usable. */
async function refused(tx: Transaction, run: () => Promise<unknown>, reason: RegExp) {
  await tx.query('savepoint refused');
  await expect(run()).rejects.toThrow(reason);
  await tx.query('rollback to savepoint refused');
}

describe('create_board with a format', () => {
  it('makes one default mandalart view when the format is left out or null', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const nullId = await one<{ id: string }>(
        tx,
        `select public.create_board('b', 2027, '핵심', '[]', null) as id`,
      );
      for (const id of [await create(tx), nullId.id, await create(tx, 'mandalart')]) {
        expect(await viewsOf(tx, id)).toMatchObject([
          { view_type: 'mandalart', title: '만다라트', is_default: true, config: {} },
        ]);
      }
    });
  });

  it('saves each format as the only default and still fills the mandalart cells', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      for (const format of PlanFormatSchema.options) {
        const id = await create(tx, format);
        expect(await defaultsOf(tx, id)).toEqual([format]);
        for (const row of await viewsOf(tx, id)) BoardViewSchema.strict().parse(row);
        expect(await rowsOf(tx, 'cells', 'board_id = $1', [id])).toHaveLength(7);
      }
    });
  });

  it('stores what the draft preview showed', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx, 'task_list');
      const goals = await rowsOf<GoalNode>(tx, 'goal_nodes', 'board_id = $1', [id]);
      const cells = await rowsOf<Cell>(tx, 'cells', 'board_id = $1', [id]);
      const outline = (list: ReturnType<typeof projectTaskList>) =>
        list.areas.map((area) => [
          area.position_index,
          area.goal.title,
          ...area.actions.map((item) => [item.position_index, item.goal.title]),
        ]);
      expect(outline(projectTaskList(goals, placementsFromCells(cells)))).toEqual(
        outline(projectTaskList(goalsFromDraft({ core_goal: '핵심', sub_goals: SUB_GOALS }))),
      );
    });
  });

  it('refuses other types and leaves no board behind', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      for (const type of ['okr', 'nope', '']) {
        await refused(tx, () => create(tx, type), /unsupported_view/);
      }
      expect(await rowsOf(tx, 'boards')).toEqual([]);
    });
  });

  it('has one version of the function, closed to visitors', async () => {
    const found = await one<{ n: number }>(
      db,
      `select count(*)::int as n from pg_proc where proname = 'create_board'
         and pronamespace = 'public'::regnamespace`,
    );
    expect(found.n).toBe(1);
    for (const sql of [
      `select public.create_board('t', 2027, 'c', '[]', 'mindmap')`,
      `select public.set_default_view(gen_random_uuid(), 'mindmap')`,
    ]) {
      await expect(asRole(db, 'anon', null, (tx) => tx.query(sql))).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      asUser(db, OTHER_USER, (tx) =>
        tx.query(`select app.set_default_view($1, gen_random_uuid(), 'mindmap')`, [DEMO_USER]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('set_default_view', () => {
  it('switches back and forth, reusing rows, with one default each time', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx);
      const first = (await viewsOf(tx, id))[0]!;
      const list = await switchTo(tx, id, 'task_list');
      expect(list).toMatchObject({ view_type: 'task_list', title: '할 일 목록', is_default: true });
      expect(await defaultsOf(tx, id)).toEqual(['task_list']);
      // Repeating it returns the same row, unchanged.
      expect(await switchTo(tx, id, 'task_list')).toEqual(list);
      await switchTo(tx, id, 'mindmap');
      expect(await defaultsOf(tx, id)).toEqual(['mindmap']);
      expect((await switchTo(tx, id, 'mandalart')).id).toBe(first.id);
      expect((await switchTo(tx, id, 'task_list')).id).toBe(list.id);
      expect(await defaultsOf(tx, id)).toEqual(['task_list']);
      expect(await viewsOf(tx, id)).toHaveLength(3);
    });
  });

  it('leaves goal data untouched, byte for byte', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const boards = await rowsOf<{ id: string }>(tx, 'boards');
      const before = await goalData(tx);
      expect(before).toContain('progress_logs\n(');
      for (const { id } of boards) {
        for (const format of ['task_list', 'mindmap', 'mandalart', 'mindmap']) {
          await switchTo(tx, id, format);
        }
      }
      expect(await goalData(tx)).toBe(before);
    });
  });

  it('refuses another user’s board, a missing board and a visitor without an id', async () => {
    const [demoBoard] = await rowsOf<{ id: string }>(db, 'boards', 'user_id = $1', [DEMO_USER]);
    await asUser(db, OTHER_USER, async (tx) => {
      await refused(tx, () => switchTo(tx, demoBoard!.id, 'mindmap'), /board_not_found/);
      const missing = '00000000-0000-4000-8000-00000000dead';
      await refused(tx, () => switchTo(tx, missing, 'mindmap'), /board_not_found/);
    });
    await expect(
      asRole(db, 'authenticated', null, (tx) => switchTo(tx, demoBoard!.id, 'mindmap')),
    ).rejects.toThrow(/not_authenticated/);
    expect(
      await rowsOf(db, 'board_views', `board_id = $1 and view_type = 'mindmap'`, [demoBoard!.id]),
    ).toEqual([]);
  });

  it('refuses unknown types and the ones without screens', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx, 'mindmap');
      const later = ViewTypeSchema.options.filter((t) => !PlanFormatSchema.safeParse(t).success);
      for (const type of [...later, 'nope', '', null]) {
        await refused(tx, () => switchTo(tx, id, type), /unsupported_view/);
      }
      expect(await defaultsOf(tx, id)).toEqual(['mindmap']);
    });
  });

  it('respects the limit of 20 views; existing ones can still be chosen', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx, 'task_list');
      await tx.query(
        `insert into public.board_views (board_id, user_id, view_type, title)
         select $1, $2, 'okr', 'OKR' from generate_series(1, 18)`,
        [id, OTHER_USER],
      );
      await refused(tx, () => switchTo(tx, id, 'mindmap'), /too_many_views/);
      expect(await defaultsOf(tx, id)).toEqual(['task_list']);
      await switchTo(tx, id, 'mandalart');
      expect(await defaultsOf(tx, id)).toEqual(['mandalart']);
      expect(await viewsOf(tx, id)).toHaveLength(20);
    });
  });

  it('works on an archived board, and on one that lost its views', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx);
      await tx.query(`update public.boards set is_archived = true where id = $1`, [id]);
      await tx.query(`delete from public.board_views where board_id = $1`, [id]);
      await switchTo(tx, id, 'mandalart');
      expect(await defaultsOf(tx, id)).toEqual(['mandalart']);
    });
  });

  it('duplicate_board keeps the chosen format', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const id = await create(tx, 'task_list');
      const copy = await one<{ id: string }>(tx, `select public.duplicate_board($1) as id`, [id]);
      expect(await defaultsOf(tx, copy.id)).toEqual(['task_list']);
      await switchTo(tx, copy.id, 'mindmap');
      expect(await defaultsOf(tx, id)).toEqual(['task_list']);
    });
  });
});

describe('around the formats', () => {
  it('account deletion removes every view', async () => {
    await db.transaction(async (tx) => {
      const board = await one<{ id: string }>(
        tx,
        `select app.create_board($1, 'b', 2027, '핵심', '[]', 'user') as id`,
        [OTHER_USER],
      );
      for (const format of PlanFormatSchema.options) {
        await tx.query(`select app.set_default_view($1, $2, $3)`, [OTHER_USER, board.id, format]);
      }
      await tx.exec('set local role service_role');
      const { counts } = await one<{ counts: Record<string, number> }>(
        tx,
        `select public.account_delete_data($1) as counts`,
        [OTHER_USER],
      );
      expect(counts).toMatchObject({ boards: 1, board_views: 3 });
      for (const table of ['boards', 'board_views', 'goal_nodes']) {
        expect(await rowsOf(tx, table, 'user_id = $1', [OTHER_USER])).toEqual([]);
      }
      await tx.rollback();
    });
  });

  it('the view type check matches the shared schema', async () => {
    const { def } = await one<{ def: string }>(
      db,
      `select pg_get_constraintdef(oid) as def from pg_constraint
       where conname = 'board_views_view_type_check'`,
    );
    const allowed = [...def.matchAll(/'([a-z_]+)'::text/g)].map((match) => match[1]);
    expect(allowed.sort()).toEqual([...ViewTypeSchema.options].sort());
  });
});
