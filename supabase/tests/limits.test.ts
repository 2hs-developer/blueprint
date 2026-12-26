import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER } from './helpers.js';

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase();
});

const createBoard = (tx: Transaction, title: string) =>
  one<{ id: string }>(tx, `select public.create_board($1, 2027, '핵심') as id`, [title]);

async function createBoards(tx: Transaction, count: number): Promise<string> {
  let last = '';
  for (let i = 0; i < count; i += 1) last = (await createBoard(tx, `b${i}`)).id;
  return last;
}

describe('board limit (50 per user, archived included)', () => {
  it('create_board refuses the 51st board with too_many_boards', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const last = await createBoards(tx, 50);
      // Archiving does not free a place.
      await tx.query(`update public.boards set is_archived = true where id = $1`, [last]);
      await tx.query('savepoint sp');
      await expect(createBoard(tx, 'one too many')).rejects.toThrow(/too_many_boards/);
      await tx.query('rollback to savepoint sp');
      // Deleting a board does.
      await tx.query(`delete from public.boards where id = $1`, [last]);
      await expect(createBoard(tx, 'fits again')).resolves.toBeTruthy();
    });
  });

  it('duplicate_board refuses at the limit too', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const last = await createBoards(tx, 49);
      await tx.query(`select public.duplicate_board($1)`, [last]);
      await expect(tx.query(`select public.duplicate_board($1)`, [last])).rejects.toThrow(
        /too_many_boards/,
      );
    });
  });

  it('the MCP path shares the limit, and one user does not use up another', async () => {
    await asRole(db, 'service_role', null, async (tx) => {
      for (let i = 0; i < 50; i += 1) {
        await tx.query(`select public.mcp_create_board($1, $2, 2027, '핵심')`, [
          OTHER_USER,
          `m${i}`,
        ]);
      }
      await tx.query('savepoint sp');
      await expect(
        tx.query(`select public.mcp_create_board($1, 'x', 2027, '핵심')`, [OTHER_USER]),
      ).rejects.toThrow(/too_many_boards/);
      await tx.query('rollback to savepoint sp');
      await expect(
        tx.query(`select public.mcp_create_board($1, 'x', 2027, '핵심')`, [DEMO_USER]),
      ).resolves.toBeTruthy();
    });
  });
});

describe('limits on rows users may insert directly', () => {
  const insertReminder = (tx: Transaction, boardId: string, status = 'pending') =>
    tx.query(
      `insert into public.reminders (user_id, board_id, message, scheduled_for, status)
       values ($1, $2, 'm', now(), $3)`,
      [OTHER_USER, boardId, status],
    );

  it('at most 100 reminders wait at a time, by insert or by status change', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const board = (await createBoard(tx, 'r')).id;
      for (let i = 0; i < 100; i += 1) await insertReminder(tx, board);
      await tx.query('savepoint sp');
      await expect(insertReminder(tx, board)).rejects.toThrow(/too_many_reminders/);
      await tx.query('rollback to savepoint sp');
      await insertReminder(tx, board, 'sent');
      await expect(
        tx.query(`update public.reminders set status = 'pending' where status = 'sent'`),
      ).rejects.toThrow(/too_many_reminders/);
    });
  });

  it('the MCP reminder function is limited the same way', async () => {
    await asRole(db, 'service_role', null, async (tx) => {
      const board = await one<{ id: string }>(
        tx,
        `select public.mcp_create_board($1, 'r', 2027, '핵심') as id`,
        [OTHER_USER],
      );
      const create = () =>
        tx.query(`select public.mcp_create_reminder($1, $2, null, 'm', 'r', now())`, [
          OTHER_USER,
          board.id,
        ]);
      for (let i = 0; i < 100; i += 1) await create();
      await expect(create()).rejects.toThrow(/too_many_reminders/);
    });
  });

  it('a user holds at most 1000 reminders in total', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const board = (await createBoard(tx, 'r')).id;
      await tx.query(
        `insert into public.reminders (user_id, board_id, message, scheduled_for, status)
         select $1, $2, 'm', now(), 'dismissed' from generate_series(1, 1000)`,
        [OTHER_USER, board],
      );
      await expect(insertReminder(tx, board, 'dismissed')).rejects.toThrow(/too_many_reminders/);
    });
  });

  it('a board holds at most 20 views and a view config at most 16 kB', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const board = (await createBoard(tx, 'v')).id;
      const addView = (config: string) =>
        tx.query(
          `insert into public.board_views (board_id, user_id, view_type, title, config)
           values ($1, $2, 'okr', 'OKR', $3::jsonb)`,
          [board, OTHER_USER, config],
        );
      const big = JSON.stringify({ blob: 'x'.repeat(17_000) });
      await tx.query('savepoint a');
      await expect(addView(big)).rejects.toThrow(/config_too_large/);
      await tx.query('rollback to savepoint a');
      await expect(
        tx.query(`update public.board_views set config = $1::jsonb where board_id = $2`, [
          big,
          board,
        ]),
      ).rejects.toThrow(/config_too_large/);
      await tx.query('rollback to savepoint a');
      // create_board already made the default view.
      for (let i = 0; i < 19; i += 1) await addView('{"a":1}');
      await expect(addView('{}')).rejects.toThrow(/too_many_views/);
    });
  });

  it('a board holds at most 200 links between goals', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      const board = await one<{ id: string }>(
        tx,
        `select public.create_board('l', 2027, '핵심', $1::jsonb) as id`,
        [
          JSON.stringify(
            Array.from({ length: 8 }, (_, s) => ({
              title: `s${s}`,
              actions: Array.from({ length: 8 }, (_, a) => `a${s}-${a}`),
            })),
          ),
        ],
      );
      const link = (limit: number, offset: number) =>
        tx.query(
          `insert into public.goal_relations
             (user_id, board_id, source_goal_id, target_goal_id, relation_type)
           select $1, $2, s.id, t.id, 'related_to'
           from public.goal_nodes s
           join public.goal_nodes t on t.board_id = s.board_id and t.id <> s.id
           where s.board_id = $2
           order by s.id, t.id
           limit $3 offset $4`,
          [OTHER_USER, board.id, limit, offset],
        );
      await link(200, 0);
      await expect(link(1, 200)).rejects.toThrow(/too_many_relations/);
    });
  });
});

describe('AI drafts: daily total across all users', () => {
  it('refuses every user once the total is used up', async () => {
    const seen = await asRole(db, 'service_role', null, async (tx) => {
      await tx.query(`delete from public.ai_draft_requests`);
      const claim = async (userId: string) =>
        (
          await one<{ ok: boolean }>(
            tx,
            `select public.ai_claim_draft($1, 10, interval '1 day', 3) as ok`,
            [userId],
          )
        ).ok;
      return [
        await claim(OTHER_USER),
        await claim(OTHER_USER),
        await claim(DEMO_USER),
        await claim(DEMO_USER),
        await claim(OTHER_USER),
      ];
    });
    expect(seen).toEqual([true, true, true, false, false]);
  });

  it('defaults to 1000 a day and keeps the per-user limit', async () => {
    const seen = await asRole(db, 'service_role', null, async (tx) => {
      await tx.query(`delete from public.ai_draft_requests`);
      // The total is a number of its own (20261226000900).
      await tx.exec(`
        reset role;
        insert into app.ai_draft_totals (hour, used) values (date_trunc('hour', now()), 999);
        set local role service_role;
      `);
      const claim = async () =>
        (await one<{ ok: boolean }>(tx, `select public.ai_claim_draft($1, 3) as ok`, [OTHER_USER]))
          .ok;
      return [await claim(), await claim()];
    });
    expect(seen).toEqual([true, false]);
  });

  it('only the server may call it', async () => {
    for (const role of ['authenticated', 'anon'] as const) {
      await expect(
        asRole(db, role, role === 'anon' ? null : OTHER_USER, (tx) =>
          tx.query(`select public.ai_claim_draft($1, 100, interval '1 day', 100000)`, [OTHER_USER]),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe('mcp_issue_token is gone', () => {
  it('no role can mint a token for an arbitrary user id', async () => {
    for (const role of ['service_role', 'authenticated', 'anon'] as const) {
      await expect(
        asRole(db, role, role === 'anon' ? null : OTHER_USER, (tx) =>
          tx.query(`select public.mcp_issue_token($1, 'x')`, [DEMO_USER]),
        ),
        role,
      ).rejects.toThrow(/does not exist/);
    }
  });
});
