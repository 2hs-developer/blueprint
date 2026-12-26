import type { Board, Cell, GoalNode } from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_TABLES,
  asRole,
  asUser,
  countOf,
  createDatabase,
  DEMO_USER,
  one,
  OTHER_USER,
  rowsOf,
} from './helpers.js';

let db: PGlite;
let board: Board;
let cells: Cell[];

const cellByTitle = (title: string) => cells.find((cell) => cell.title === title) as Cell;

beforeAll(async () => {
  db = await createDatabase();
  board = (await rowsOf<Board>(db, 'boards', `title = '2027 나의 청사진'`))[0] as Board;
  cells = await rowsOf<Cell>(db, 'cells', 'board_id = $1', [board.id]);

  // Give the demo user a row in the tables the seed leaves empty.
  await db.query(
    `insert into public.mcp_tokens (user_id, label, token_hash) values ($1, 'Claude', 'hash-a')`,
    [DEMO_USER],
  );
  await db.query(
    `insert into public.entitlements (user_id, tier, source) values ($1, 'plus', 'promo')`,
    [DEMO_USER],
  );
  await db.query(
    `insert into public.print_exports (user_id, board_id, export_type, preset)
     values ($1, $2, 'pdf', 'a4')`,
    [DEMO_USER, board.id],
  );
  await db.query(
    `insert into public.share_tokens (user_id, board_id, token_hash) values ($1, $2, 'share-a')`,
    [DEMO_USER, board.id],
  );
  await db.query(`insert into public.plan_starts (user_id, line, year) values ($1, '글', 2027)`, [
    DEMO_USER,
  ]);
});

describe('row level security: users are isolated', () => {
  it('the owner sees their rows in every table', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      for (const table of ALL_TABLES) {
        expect(await countOf(tx, table), table).toBeGreaterThan(0);
      }
    });
  });

  it('another user sees nothing in any table', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      for (const table of ALL_TABLES) {
        expect(await countOf(tx, table), table).toBe(0);
      }
    });
  });

  it('a signed-out visitor cannot read any table or call any function', async () => {
    for (const table of ALL_TABLES) {
      await expect(
        asRole(db, 'anon', null, (tx) => countOf(tx, table)),
        table,
      ).rejects.toThrow(/permission denied/);
    }
    await expect(
      asRole(db, 'anon', null, (tx) => tx.query(`select public.create_board('t', 2027, 'c')`)),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asRole(db, 'anon', null, (tx) =>
        tx.query(`select app.create_board(null, 't', 2027, 'c', '[]', 'user')`),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('another user cannot change or delete the owner’s rows', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const changed = async (sql: string, params: unknown[] = []) =>
        (await tx.query(sql, params)).affectedRows ?? 0;
      expect(await changed(`update public.boards set title = 'x' where id = $1`, [board.id])).toBe(
        0,
      );
      expect(await changed(`delete from public.boards where id = $1`, [board.id])).toBe(0);
      expect(await changed(`delete from public.reminders`)).toBe(0);
      expect(await changed(`delete from public.mcp_tokens`)).toBe(0);
      expect(await changed(`delete from public.goal_relations`)).toBe(0);
      expect(await changed(`update public.board_views set title = 'x'`)).toBe(0);
      expect(await changed(`update public.profiles set theme_mode = 'dark'`)).toBe(0);
    });
    expect(await countOf(db, 'boards')).toBe(2);
  });

  it('another user cannot attach rows to the owner’s board', async () => {
    const attempts: [string, unknown[]][] = [
      [
        `insert into public.reminders (user_id, board_id, message, scheduled_for)
         values ($1, $2, 'hi', now())`,
        [OTHER_USER, board.id],
      ],
      [
        `insert into public.reminders (user_id, board_id, message, scheduled_for)
         values ($1, $2, 'hi', now())`,
        [DEMO_USER, board.id],
      ],
      [
        `insert into public.board_views (user_id, board_id, view_type, title)
         values ($1, $2, 'okr', 'OKR')`,
        [OTHER_USER, board.id],
      ],
      [
        `insert into public.goal_relations (user_id, board_id, source_goal_id, target_goal_id, relation_type)
         values ($1, $2, $3, $4, 'blocks')`,
        [OTHER_USER, board.id, cells[0]!.goal_node_id, cells[1]!.goal_node_id],
      ],
      [`insert into public.profiles (user_id) values ($1)`, [DEMO_USER]],
    ];
    for (const [sql, params] of attempts) {
      await expect(
        asUser(db, OTHER_USER, (tx) => tx.query(sql, params)),
        sql,
      ).rejects.toThrow(/row-level security|foreign key|duplicate key/);
    }
  });

  it('another user cannot reach the owner’s goals through the write functions', async () => {
    const action = cellByTitle('주 3회 30분 달리기');
    const calls: [string, unknown[]][] = [
      [`select public.update_progress($1, 10)`, [action.id]],
      [`select public.delete_cell($1)`, [action.id]],
      [`select public.upsert_cell($1, '{"title":"x"}', $2)`, [board.id, action.id]],
      [`select public.duplicate_board($1)`, [board.id]],
    ];
    for (const [sql, params] of calls) {
      await expect(
        asUser(db, OTHER_USER, (tx) => tx.query(sql, params)),
        sql,
      ).rejects.toThrow(/cell_not_found|board_not_found/);
    }
  });
});

describe('writes go through the functions only', () => {
  it('even the owner cannot write goal_nodes, cells, progress_logs or boards directly', async () => {
    const action = cellByTitle('주 3회 30분 달리기');
    const attempts: [string, unknown[]][] = [
      [
        `update public.goal_nodes set progress_pct = 1, status = 'in_progress' where id = $1`,
        [action.goal_node_id],
      ],
      [`delete from public.goal_nodes where id = $1`, [action.goal_node_id]],
      [`update public.cells set title = 'x' where id = $1`, [action.id]],
      [`delete from public.cells where id = $1`, [action.id]],
      [`delete from public.progress_logs`, []],
      [`insert into public.boards (user_id, title, year) values ($1, 'x', 2027)`, [DEMO_USER]],
      [`update public.boards set user_id = $1`, [OTHER_USER]],
    ];
    for (const [sql, params] of attempts) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(sql, params)),
        sql,
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('nobody can grant themselves an entitlement or change server-owned rows', async () => {
    const attempts = [
      `insert into public.entitlements (user_id, tier, source) values ('${DEMO_USER}', 'pro', 'promo')`,
      `update public.entitlements set tier = 'pro'`,
      `delete from public.print_exports`,
      `update public.share_tokens set revoked_at = null`,
      `update public.mcp_tokens set token_hash = 'mine'`,
      `insert into public.mcp_tokens (user_id, label, token_hash) values ('${DEMO_USER}', 'x', 'h')`,
    ];
    for (const sql of attempts) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('the owner can edit board details, reminders, relations, tokens and profile', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const changed = async (sql: string, params: unknown[] = []) =>
        (await tx.query(sql, params)).affectedRows ?? 0;
      expect(
        await changed(`update public.boards set is_archived = true where id = $1`, [board.id]),
      ).toBe(1);
      expect(await changed(`update public.reminders set status = 'dismissed'`)).toBe(1);
      expect(await changed(`update public.profiles set theme_mode = 'dark'`)).toBe(1);
      expect(await changed(`update public.mcp_tokens set label = 'Pickle'`)).toBe(1);
      expect(
        await changed(
          `insert into public.reminders (user_id, board_id, cell_id, message, scheduled_for)
           values ($1, $2, $3, '확인해요', now())`,
          [DEMO_USER, board.id, cells[5]!.id],
        ),
      ).toBe(1);
      expect(await changed(`delete from public.goal_relations`)).toBe(3);
      expect(await changed(`delete from public.boards where id = $1`, [board.id])).toBe(1);
      // Deleting a board removes everything that hangs off it.
      expect(await countOf(tx, 'cells')).toBe(9);
      expect(await countOf(tx, 'reminders')).toBe(0);
      expect(await countOf(tx, 'share_tokens')).toBe(0);
    });
  });
});

describe('write functions', () => {
  const goalOf = async (tx: Transaction, cellId: string) =>
    one<GoalNode>(
      tx,
      `select g.* from public.goal_nodes g join public.cells c on c.goal_node_id = g.id where c.id = $1`,
      [cellId],
    );
  const call = async <T>(tx: Transaction, sql: string, params: unknown[] = []) =>
    (await one<{ r: T }>(tx, `select to_jsonb(${sql}) as r`, params)).r;

  it('create_board makes the board, its default view, core goal, sub goals and actions', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const boardId = await call<string>(tx, `public.create_board($1, 2027, $2, $3::jsonb)`, [
        '새 보드',
        '핵심',
        JSON.stringify([{ title: 'A', actions: ['a1', 'a2'] }, { title: 'B' }]),
      ]);
      const made = await rowsOf<Cell>(tx, 'cells', 'board_id = $1', [boardId]);
      expect(made.map((cell) => [cell.level, cell.title, cell.position_index]).sort()).toEqual(
        [
          ['core', '핵심', 4],
          ['sub', 'A', 0],
          ['sub', 'B', 1],
          ['action', 'a1', 0],
          ['action', 'a2', 1],
        ].sort(),
      );
      expect(await countOf(tx, 'goal_nodes')).toBe(5);
      expect(await rowsOf(tx, 'board_views')).toMatchObject([
        { view_type: 'mandalart', is_default: true, user_id: OTHER_USER },
      ]);
    });
  });

  it('create_board rejects bad input', async () => {
    const nine = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ title: `g${i}` })));
    const nineActions = JSON.stringify([
      { title: 's', actions: Array.from({ length: 9 }, (_, i) => `a${i}`) },
    ]);
    const cases: [unknown[], RegExp][] = [
      [['t', 'c', nine], /too_many_sub_goals/],
      [['t', 'c', nineActions], /too_many_actions/],
      [['t', 'c', JSON.stringify([{ title: '  ' }])], /title_required/],
      [['t', '', '[]'], /title_required/],
      [['', 'c', '[]'], /title_required/],
    ];
    for (const [params, message] of cases) {
      await expect(
        asUser(db, OTHER_USER, (tx) =>
          tx.query(`select public.create_board($1, 2027, $2, $3::jsonb)`, params),
        ),
      ).rejects.toThrow(message);
    }
  });

  it("set_goal_period sets and clears the period of the caller's own goal only", async () => {
    const target = cellByTitle('책 24권 읽기');
    await asUser(db, DEMO_USER, async (tx) => {
      const set = await tx.query<{ period: string | null; updated_by: string }>(
        `select * from public.set_goal_period($1, 'quarter')`,
        [target.id],
      );
      expect(set.rows[0]).toMatchObject({ period: 'quarter', updated_by: 'user' });
      const cleared = await tx.query<{ period: string | null }>(
        `select * from public.set_goal_period($1, null)`,
        [target.id],
      );
      expect(cleared.rows[0]!.period).toBeNull();
      await expect(
        tx.query(`select public.set_goal_period($1, 'decade')`, [target.id]),
      ).rejects.toThrow(/invalid_period/);
    });
    await expect(
      asUser(db, OTHER_USER, (tx) =>
        tx.query(`select public.set_goal_period($1, 'month')`, [target.id]),
      ),
    ).rejects.toThrow();
  });

  it('upsert_cell edits by id and keeps the goal node and the cell in step', async () => {
    const target = cellByTitle('책 24권 읽기');
    await asUser(db, DEMO_USER, async (tx) => {
      const updated = await call<Cell>(tx, `public.upsert_cell($1, $2::jsonb, $3)`, [
        board.id,
        JSON.stringify({
          title: '책 30권 읽기',
          memo: '분야 섞어서',
          target_date: '2027-12-31',
          color: '#2B59FF',
        }),
        target.id,
      ]);
      expect(updated).toMatchObject({
        id: target.id,
        title: '책 30권 읽기',
        memo: '분야 섞어서',
        target_date: '2027-12-31',
        color: '#2B59FF',
        progress_pct: 50,
        updated_by: 'user',
      });
      expect(await goalOf(tx, target.id)).toMatchObject({
        title: '책 30권 읽기',
        memo: '분야 섞어서',
      });

      // Absent keys stay; null clears.
      const cleared = await call<Cell>(tx, `public.upsert_cell($1, '{"memo": null}', $2)`, [
        board.id,
        target.id,
      ]);
      expect(cleared).toMatchObject({ title: '책 30권 읽기', memo: null, color: '#2B59FF' });
    });
  });

  it('upsert_cell by position creates the goal, and the parent becomes calculated', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const boardId = await call<string>(
        tx,
        `public.create_board('b', 2027, 'core', '[{"title":"S"}]')`,
      );
      const [core, sub] = ['core', 'sub'].map(async (level) =>
        one<Cell>(tx, `select * from public.cells where board_id = $1 and level = $2`, [
          boardId,
          level,
        ]),
      );
      const subCell = await sub!;
      const coreCell = await core!;

      // S has no actions yet: direct input works.
      await tx.query(`select public.update_progress($1, 60)`, [subCell.id]);
      expect((await goalOf(tx, coreCell.id)).progress_pct).toBe(8); // 60 / 8 = 7.5 -> 8

      const action = await call<Cell>(
        tx,
        `public.upsert_cell($1, '{"title":"first"}', null, 'action', $2, 7)`,
        [boardId, subCell.id],
      );
      expect(action).toMatchObject({
        level: 'action',
        position_index: 7,
        parent_cell_id: subCell.id,
        progress_pct: 0,
      });
      // S now has a child, so it is recalculated from it (0 / 8).
      expect(await goalOf(tx, subCell.id)).toMatchObject({ progress_pct: 0, status: 'todo' });
      expect((await goalOf(tx, coreCell.id)).progress_pct).toBe(0);

      // Same position again edits instead of creating.
      const again = await call<Cell>(
        tx,
        `public.upsert_cell($1, '{"title":"renamed"}', null, 'action', $2, 7)`,
        [boardId, subCell.id],
      );
      expect(again.id).toBe(action.id);
      expect(again.title).toBe('renamed');

      // The core goal is edited at position 4.
      const coreEdit = await call<Cell>(
        tx,
        `public.upsert_cell($1, '{"title":"new core"}', null, 'core')`,
        [boardId],
      );
      expect(coreEdit).toMatchObject({ id: coreCell.id, title: 'new core' });
    });
  });

  it('upsert_cell rejects bad addresses and fields', async () => {
    const sub = cellByTitle('건강');
    const action = cellByTitle('주 3회 30분 달리기');
    const core = cells.find((cell) => cell.level === 'core')!;
    const cases: [string, unknown[], RegExp][] = [
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'action', $2, 4)`,
        [board.id, sub.id],
        /invalid_position/,
      ],
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'action', null, 0)`,
        [board.id],
        /parent_required/,
      ],
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'action', $2, 0)`,
        [board.id, core.id],
        /invalid_parent/,
      ],
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'sub', $2, 0)`,
        [board.id, sub.id],
        /invalid_parent/,
      ],
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'action', $2, 0)`,
        [board.id, action.id],
        /invalid_parent/,
      ],
      [
        `public.upsert_cell($1, '{"title":"x"}', null, 'core', null, 0)`,
        [board.id],
        /invalid_position/,
      ],
      [`public.upsert_cell($1, '{"title":"x"}')`, [board.id], /invalid_level/],
      [
        `public.upsert_cell($1, '{"progress_pct": 100}', $2)`,
        [board.id, action.id],
        /invalid_fields/,
      ],
      [`public.upsert_cell($1, '{"title": null}', $2)`, [board.id, action.id], /title_required/],
      [
        `public.upsert_cell($1, '{"color": "blue"}', $2)`,
        [board.id, action.id],
        /goal_nodes_color_check/,
      ],
    ];
    for (const [sql, params, message] of cases) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(`select ${sql}`, params)),
        sql,
      ).rejects.toThrow(message);
    }
  });

  it('update_progress follows the status rules of PRD 4.4', async () => {
    const target = cellByTitle('영어 회화 주 2회');
    await asUser(db, DEMO_USER, async (tx) => {
      const run = (args: string) =>
        call<Cell>(tx, `public.update_progress($1, ${args})`, [target.id]);
      const state = (cell: Cell) => [cell.status, cell.progress_pct];

      expect(state(await run('0, null'))).toEqual(['todo', 0]);
      expect(state(await run('60'))).toEqual(['in_progress', 60]);
      expect(state(await run('0'))).toEqual(['in_progress', 0]);
      expect(state(await run('100'))).toEqual(['done', 100]);
      expect(state(await run('70'))).toEqual(['in_progress', 70]);
      expect(state(await run(`null, 'done'`))).toEqual(['done', 100]);
      expect(state(await run(`null, 'in_progress'`))).toEqual(['in_progress', 99]);
      expect(state(await run(`30, 'done'`))).toEqual(['done', 100]);
      expect(state(await run(`100, 'in_progress'`))).toEqual(['done', 100]);
      expect(state(await run('0'))).toEqual(['todo', 0]);
      expect(state(await run(`null, 'in_progress'`))).toEqual(['in_progress', 0]);
      expect(state(await run(`null, 'todo'`))).toEqual(['todo', 0]);
      expect(await goalOf(tx, target.id)).toMatchObject({ status: 'todo', progress_pct: 0 });
    });
  });

  it('update_progress recalculates parents, logs direct input and keeps notes', async () => {
    const target = cellByTitle('영어 회화 주 2회');
    const sub = cellByTitle('배움');
    const core = cells.find((cell) => cell.level === 'core')!;
    await asUser(db, DEMO_USER, async (tx) => {
      const logsBefore = await countOf(tx, 'progress_logs');
      const subBefore = (await goalOf(tx, sub.id)).progress_pct;
      const coreBefore = (await goalOf(tx, core.id)).progress_pct;
      const current = (await goalOf(tx, target.id)).progress_pct;

      const next = current === 100 ? 0 : 100;
      await tx.query(`select public.update_progress($1, $2, null, $3, 'web')`, [
        target.id,
        next,
        '  메모  ',
      ]);
      expect((await goalOf(tx, sub.id)).progress_pct).not.toBe(subBefore);
      expect((await goalOf(tx, core.id)).progress_pct).not.toBe(coreBefore);
      expect(await rowsOf(tx, 'cells', 'id = $1', [sub.id])).toMatchObject([
        { progress_pct: (await goalOf(tx, sub.id)).progress_pct },
      ]);

      // Exactly one log row: the action. Parents are not logged.
      expect(await countOf(tx, 'progress_logs')).toBe(logsBefore + 1);
      const log = await one(
        tx,
        `select * from public.progress_logs order by logged_at desc, id limit 1`,
      );
      expect(log).toMatchObject({
        cell_id: target.id,
        goal_node_id: target.goal_node_id,
        previous_pct: current,
        new_pct: next,
        delta_note: '메모',
        source: 'web',
      });

      // Same value, no note: nothing to log. Note only: logged.
      await tx.query(`select public.update_progress($1, $2)`, [target.id, next]);
      expect(await countOf(tx, 'progress_logs')).toBe(logsBefore + 1);
      await tx.query(`select public.update_progress($1, $2, null, '기록만')`, [target.id, next]);
      expect(await countOf(tx, 'progress_logs')).toBe(logsBefore + 2);
    });
  });

  it('update_progress refuses calculated goals and bad input', async () => {
    const sub = cellByTitle('건강');
    const core = cells.find((cell) => cell.level === 'core')!;
    const action = cellByTitle('주 3회 30분 달리기');
    const cases: [string, unknown[], RegExp][] = [
      [`public.update_progress($1, 50)`, [sub.id], /derived_progress_locked/],
      [`public.update_progress($1, null, 'done')`, [core.id], /derived_progress_locked/],
      [`public.update_progress($1)`, [action.id], /progress_required/],
      [`public.update_progress($1, 101)`, [action.id], /invalid_progress/],
      [`public.update_progress($1, -1)`, [action.id], /invalid_progress/],
      [`public.update_progress($1, null, 'paused')`, [action.id], /invalid_status/],
      [`public.update_progress($1, 10, null, null, 'email')`, [action.id], /invalid_source/],
      [`public.update_progress($1, 10, null, null, 'mcp')`, [action.id], /invalid_source/],
      [
        `public.update_progress($1, 10)`,
        ['00000000-0000-4000-8000-00000000ffff'],
        /cell_not_found/,
      ],
    ];
    for (const [sql, params, message] of cases) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(`select ${sql}`, params)),
        sql,
      ).rejects.toThrow(message);
    }
  });

  it('delete_cell removes the goal with everything under it and recalculates', async () => {
    const sub = cellByTitle('건강');
    const core = cells.find((cell) => cell.level === 'core')!;
    await asUser(db, DEMO_USER, async (tx) => {
      const coreBefore = (await goalOf(tx, core.id)).progress_pct;
      const logsBefore = await countOf(tx, 'progress_logs');
      await tx.query(`select public.delete_cell($1)`, [sub.id]);
      expect(await countOf(tx, 'cells')).toBe(73 + 9 - 9);
      expect(await countOf(tx, 'goal_nodes')).toBe(73 + 9 - 9);
      // 건강 was at 100%, so the board drops by 100 / 8 = 12.5 points.
      expect([12, 13]).toContain(coreBefore - (await goalOf(tx, core.id)).progress_pct);
      // Its history goes with it; the reminder pointed at one of its actions.
      expect(await countOf(tx, 'progress_logs')).toBe(logsBefore - 8);
      expect(await countOf(tx, 'reminders')).toBe(0);
    });
  });

  it('a goal whose last child is removed keeps its value and accepts direct input again', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const boardId = await call<string>(
        tx,
        `public.create_board('b', 2027, 'core', '[{"title":"S","actions":["only"]}]')`,
      );
      const sub = await one<Cell>(
        tx,
        `select * from public.cells where board_id = $1 and level = 'sub'`,
        [boardId],
      );
      const action = await one<Cell>(
        tx,
        `select * from public.cells where board_id = $1 and level = 'action'`,
        [boardId],
      );
      await tx.query(`select public.update_progress($1, 80)`, [action.id]);
      expect((await goalOf(tx, sub.id)).progress_pct).toBe(10);

      await tx.query(`select public.delete_cell($1)`, [action.id]);
      expect(await goalOf(tx, sub.id)).toMatchObject({ progress_pct: 10, status: 'in_progress' });
      const direct = await call<Cell>(tx, `public.update_progress($1, 45)`, [sub.id]);
      expect(direct.progress_pct).toBe(45);
    });
  });

  it('delete_cell keeps the core goal', async () => {
    const core = cells.find((cell) => cell.level === 'core')!;
    await expect(
      asUser(db, DEMO_USER, (tx) => tx.query(`select public.delete_cell($1)`, [core.id])),
    ).rejects.toThrow(/core_goal_required/);
  });

  it('duplicate_board copies goals, relations, views and cells but no history', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const copyId = await call<string>(tx, `public.duplicate_board($1)`, [board.id]);
      expect(copyId).not.toBe(board.id);
      const copy = await one<Board>(tx, `select * from public.boards where id = $1`, [copyId]);
      expect(copy).toMatchObject({
        title: '2027 나의 청사진 (복사본)',
        year: 2027,
        is_archived: false,
      });

      const shape = async (id: string) =>
        (
          await tx.query(
            `select c.level, c.position_index, p.position_index as parent_position, c.title,
                    c.status, c.progress_pct, g.title as goal_title, g.progress_pct as goal_pct
             from public.cells c
             join public.goal_nodes g on g.id = c.goal_node_id and g.board_id = c.board_id
             left join public.cells p on p.id = c.parent_cell_id
             where c.board_id = $1
             order by c.level, parent_position, c.position_index`,
            [id],
          )
        ).rows;
      const original = await shape(board.id);
      expect(original).toHaveLength(73);
      // Habits are copied without their checks (20261226000400), so they
      // start at 0% and the goals above them are recalculated. Everything
      // else — places, titles and directly entered values — is identical.
      const habits = (
        await tx.query<{ title: string }>(
          `select g.title from public.goal_nodes g
           where g.board_id = $1
             and exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = g.id)`,
          [board.id],
        )
      ).rows.map((row) => row.title);
      expect(habits).toHaveLength(3);
      type Shape = { level: string; title: string } & Record<string, unknown>;
      const comparable = (rows: Shape[], habitValue: number | null) =>
        rows.map((row) =>
          row.level !== 'action'
            ? { ...row, status: null, progress_pct: null, goal_pct: null }
            : habits.includes(row.title) && habitValue !== null
              ? { ...row, status: 'todo', progress_pct: habitValue, goal_pct: habitValue }
              : row,
        );
      expect(comparable((await shape(copyId)) as Shape[], null)).toEqual(
        comparable(original as Shape[], 0),
      );

      const counts = await one<{ relations: number; views: number; logs: number; shared: number }>(
        tx,
        `select
           (select count(*)::int from public.goal_relations where board_id = $1) as relations,
           (select count(*)::int from public.board_views where board_id = $1) as views,
           (select count(*)::int from public.progress_logs l join public.goal_nodes g
              on g.id = l.goal_node_id where g.board_id = $1) as logs,
           (select count(*)::int from public.goal_nodes a join public.goal_nodes b
              on a.id = b.id where a.board_id = $1 and b.board_id = $2) as shared`,
        [copyId, board.id],
      );
      expect(counts).toEqual({ relations: 3, views: 1, logs: 0, shared: 0 });
    });
  });

  it('duplicate_board can start the copy at 0% under a new title and year', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const copyId = await call<string>(
        tx,
        `public.duplicate_board($1, '2028 청사진', 2028, true)`,
        [board.id],
      );
      const copy = await one<Board>(tx, `select * from public.boards where id = $1`, [copyId]);
      expect(copy).toMatchObject({ title: '2028 청사진', year: 2028 });
      const progress = await one<{ goals: number; started: number; cells_started: number }>(
        tx,
        `select count(*)::int as goals,
                count(*) filter (where progress_pct > 0 or status <> 'todo')::int as started,
                (select count(*)::int from public.cells
                 where board_id = $1 and (progress_pct > 0 or status <> 'todo')) as cells_started
         from public.goal_nodes where board_id = $1`,
        [copyId],
      );
      expect(progress).toEqual({ goals: 73, started: 0, cells_started: 0 });
    });
  });
});

describe('integrity constraints', () => {
  it('reject inconsistent rows even for the server', async () => {
    const action = cellByTitle('주 3회 30분 달리기');
    const sub = cellByTitle('건강');
    const other = (await rowsOf<Board>(db, 'boards', `title = '2027 사이드 프로젝트'`))[0]!;
    const cases: [string, unknown[], RegExp][] = [
      [
        `update public.goal_nodes set status = 'done', progress_pct = 50 where id = $1`,
        [action.goal_node_id],
        /goal_nodes_done_is_100/,
      ],
      [
        `update public.goal_nodes set status = 'in_progress', progress_pct = 100 where id = $1`,
        [action.goal_node_id],
        /goal_nodes_done_is_100/,
      ],
      [
        `update public.goal_nodes set status = 'todo', progress_pct = 10 where id = $1`,
        [action.goal_node_id],
        /goal_nodes_todo_is_0/,
      ],
      [
        `update public.goal_nodes set board_id = $2 where id = $1`,
        [action.goal_node_id, other.id],
        /foreign key|violates/,
      ],
      [
        `update public.goal_nodes set user_id = $2 where id = $1`,
        [action.goal_node_id, OTHER_USER],
        /foreign key/,
      ],
      [
        `update public.cells set position_index = 4 where id = $1`,
        [action.id],
        /cells_core_is_center/,
      ],
      [
        `update public.cells set position_index = 1 where id = $1`,
        [action.id],
        /cells_slot_unique/,
      ],
      [
        `insert into public.goal_nodes (user_id, board_id, level, title) values ($1, $2, 'core', 'second core')`,
        [DEMO_USER, board.id],
        /goal_nodes_one_core_per_board/,
      ],
      [
        `insert into public.board_views (user_id, board_id, view_type, title, is_default) values ($1, $2, 'okr', 'OKR', true)`,
        [DEMO_USER, board.id],
        /board_views_one_default_per_board/,
      ],
      [
        `insert into public.reminders (user_id, board_id, cell_id, message, scheduled_for) values ($1, $2, $3, 'x', now())`,
        [DEMO_USER, other.id, sub.id],
        /cell_not_found/,
      ],
      [
        `insert into public.goal_relations (user_id, board_id, source_goal_id, target_goal_id, relation_type) values ($1, $2, $3, $3, 'blocks')`,
        [DEMO_USER, board.id, sub.goal_node_id],
        /goal_relations_not_self/,
      ],
      [
        `insert into public.mcp_tokens (user_id, label, token_hash) values ($1, 'dup', 'hash-a')`,
        [OTHER_USER],
        /mcp_tokens_token_hash_key/,
      ],
    ];
    for (const [sql, params, message] of cases) {
      await expect(db.query(sql, params), sql).rejects.toThrow(message);
    }
  });
});
