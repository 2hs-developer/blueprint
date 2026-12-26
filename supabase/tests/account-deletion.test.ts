import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELETE_ACCOUNT_CONFIRMATION } from '@blueprint/shared-types';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  handleDeleteAccount,
  kakaoUnlink,
  type DeleteAccountDeps,
} from '../functions/_shared/account.ts';
import {
  ALL_TABLES,
  asRole,
  asUser,
  countOf,
  createDatabase,
  DEMO_USER,
  OTHER_USER,
} from './helpers.js';

const seedSql = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'seed.sql'),
  'utf8',
);
const CONFIRM = { confirm: DELETE_ACCOUNT_CONFIRMATION };

const PRIVATE_TABLES = ['applied_changes', 'mcp_usage'];

type Snapshot = Record<string, string[]>;

/** Every row of every table, as sorted JSON text. */
async function snapshot(db: PGlite): Promise<Snapshot> {
  const result: Snapshot = {};
  for (const table of ALL_TABLES) {
    const rows = await db.query<{ row: string }>(
      `select to_jsonb(t)::text as row from public.${table} t order by 1`,
    );
    result[table] = rows.rows.map((item) => item.row);
  }
  return result;
}

/** Gives a user at least one row in every table that needs more than a board. */
async function fillTables(db: PGlite, userId: string, tag: string): Promise<void> {
  const board = `(select id from public.boards where user_id = '${userId}' limit 1)`;
  await db.exec(`
    insert into public.mcp_tokens (user_id, label, token_hash) values ('${userId}', 'Claude', 'mcp-${tag}');
    insert into public.entitlements (user_id, tier, source) values ('${userId}', 'plus', 'promo');
    insert into public.print_exports (user_id, board_id, export_type, preset, status, storage_path, entitlement_id)
      values ('${userId}', ${board}, 'pdf', 'a4', 'ready', '${userId}/plan-${tag}.pdf',
              (select id from public.entitlements where user_id = '${userId}' limit 1));
    insert into public.print_exports (user_id, board_id, export_type, preset)
      values ('${userId}', ${board}, 'png', 'poster');
    insert into public.share_tokens (user_id, board_id, token_hash) values ('${userId}', ${board}, 'share-${tag}');
    insert into public.plan_starts (user_id, line, year) values ('${userId}', '시작 전 글', 2027);
  `);
}

/**
 * A database with two full accounts. The other user is built first and
 * snapshotted, then the demo user (the one to delete) is added from the
 * seed. Fails when the demo user has no row in some table, so a table added
 * later must be covered here and cleaned up by the deletion.
 */
async function build(): Promise<{ db: PGlite; others: Snapshot }> {
  const db = await createDatabase({ seed: false });
  await db.exec(`
    do $$
    declare
      v_board uuid;
    begin
      v_board := app.create_board(
        '${OTHER_USER}', '남의 보드', 2027, '남의 목표',
        '[{"title": "영역", "actions": ["실행 하나", "실행 둘"]}]'::jsonb, 'user'
      );
      perform app.update_progress(
        '${OTHER_USER}',
        (select c.id from public.cells c where c.board_id = v_board and c.title = '실행 하나'),
        50, null, null, 'web'
      );
      insert into public.profiles (user_id) values ('${OTHER_USER}');
      insert into public.goal_relations (user_id, board_id, source_goal_id, target_goal_id, relation_type)
      select '${OTHER_USER}', v_board, s.id, t.id, 'related_to'
      from public.goal_nodes s, public.goal_nodes t
      where s.board_id = v_board and s.title = '실행 하나' and t.title = '실행 둘' and t.board_id = v_board;
      insert into public.reminders (user_id, board_id, cell_id, cadence, message, scheduled_for)
      select '${OTHER_USER}', v_board, c.id, 'contextual', '남의 알림', now() + interval '1 day'
      from public.cells c where c.board_id = v_board and c.title = '실행 하나';
      insert into public.ai_draft_requests (user_id) values ('${OTHER_USER}');
      -- A habit with one check (a past date, whatever day the tests run on).
      perform app.set_goal_repeat(
        '${OTHER_USER}',
        (select g.id from public.goal_nodes g where g.board_id = v_board and g.title = '실행 둘'),
        '{"kind": "daily"}'::jsonb, date '2026-12-01', 'web'
      );
      perform app.set_habit_check(
        '${OTHER_USER}',
        (select g.id from public.goal_nodes g where g.board_id = v_board and g.title = '실행 둘'),
        date '2026-12-01', true, 'web'
      );
    end;
    $$;
  `);
  await fillTables(db, OTHER_USER, 'other');
  const others = await snapshot(db);

  await db.exec(seedSql);
  await fillTables(db, DEMO_USER, 'demo');
  for (const table of ALL_TABLES) {
    expect(others[table]!.length, `other user has no row in ${table}`).toBeGreaterThan(0);
    expect(await countOf(db, table), `demo user has no row in ${table}`).toBeGreaterThan(
      others[table]!.length,
    );
  }
  return { db, others };
}

let base: { db: PGlite; others: Snapshot };

beforeAll(async () => {
  base = await build();
}, 60_000);

/** A private copy of the two-account database, so tests cannot affect each other. */
async function setup(): Promise<{ db: PGlite; others: Snapshot }> {
  return { db: (await base.db.clone()) as PGlite, others: base.others };
}

/** Runs and commits as the service role, the way the Edge Function does. */
async function asService<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    return fn(tx);
  });
}

const authUsers = async (db: PGlite) =>
  (await db.query<{ id: string }>('select id from auth.users order by id')).rows.map((r) => r.id);

/** The Edge Function's wiring, against the test database. */
function depsFor(db: PGlite, overrides: Partial<DeleteAccountDeps> = {}) {
  const removed: string[] = [];
  const deps: DeleteAccountDeps = {
    userId: DEMO_USER,
    exportPaths: (userId) =>
      asService(db, async (tx) => {
        const found = await tx.query<{ paths: string[] }>(
          'select public.account_export_paths($1) as paths',
          [userId],
        );
        return found.rows[0]!.paths;
      }),
    removeFiles: async (paths) => {
      removed.push(...paths);
    },
    deleteData: (userId) =>
      asService(db, async (tx) => {
        const deleted = await tx.query<{ counts: Record<string, number> }>(
          'select public.account_delete_data($1) as counts',
          [userId],
        );
        return deleted.rows[0]!.counts;
      }),
    deleteAuthUser: async (userId) => {
      await db.query('delete from auth.users where id = $1', [userId]);
    },
    ...overrides,
  };
  return { deps, removed };
}

describe('account_delete_data (database function)', () => {
  it('removes every row of the user from every table and leaves others alone', async () => {
    const { db, others } = await setup();
    const before: Record<string, number> = {};
    for (const table of ALL_TABLES) before[table] = await countOf(db, table);

    const counts = await asService(
      db,
      async (tx) =>
        (
          await tx.query<{ counts: Record<string, number> }>(
            'select public.account_delete_data($1) as counts',
            [DEMO_USER],
          )
        ).rows[0]!.counts,
    );

    // Only the other user's rows are left, unchanged — before the Auth user
    // is deleted, so nothing here relies on a cascade from auth.users.
    expect(await snapshot(db)).toEqual(others);
    // Every table is reported, with the real number of rows removed.
    // Two are in the private schema; apply-once and shared-limits tests cover them.
    expect(Object.keys(counts).sort()).toEqual([...ALL_TABLES, ...PRIVATE_TABLES].sort());
    for (const table of ALL_TABLES) {
      expect(counts[table], table).toBe(before[table]! - others[table]!.length);
    }
    expect(await authUsers(db)).toEqual([DEMO_USER, OTHER_USER]);
  });

  it('is safe to run again and for a user without data', async () => {
    const { db, others } = await setup();
    const run = (userId: string) =>
      asService(
        db,
        async (tx) =>
          (
            await tx.query<{ counts: Record<string, number> }>(
              'select public.account_delete_data($1) as counts',
              [userId],
            )
          ).rows[0]!.counts,
      );
    await run(DEMO_USER);
    const again = await run(DEMO_USER);
    expect(Object.values(again).every((n) => n === 0)).toBe(true);
    const nobody = await run('00000000-0000-4000-8000-00000000dead');
    expect(Object.values(nobody).every((n) => n === 0)).toBe(true);
    expect(await snapshot(db)).toEqual(others);
    await expect(run(null as unknown as string)).rejects.toThrow(/user_required/);
  });

  it('cannot be called by a signed-in user or a visitor', async () => {
    const { db } = await setup();
    const before = await snapshot(db);
    for (const sql of [
      `select public.account_delete_data('${DEMO_USER}')`,
      `select public.account_delete_data('${OTHER_USER}')`,
      `select public.account_export_paths('${DEMO_USER}')`,
    ]) {
      await expect(asUser(db, DEMO_USER, (tx) => tx.query(sql))).rejects.toThrow(
        /permission denied/,
      );
      await expect(asRole(db, 'anon', null, (tx) => tx.query(sql))).rejects.toThrow(
        /permission denied/,
      );
    }
    expect(await snapshot(db)).toEqual(before);
  });

  it("lists only the user's own export files", async () => {
    const { db } = await setup();
    const paths = await asService(
      db,
      async (tx) =>
        (
          await tx.query<{ paths: string[] }>('select public.account_export_paths($1) as paths', [
            DEMO_USER,
          ])
        ).rows[0]!.paths,
    );
    expect(paths).toEqual([`${DEMO_USER}/plan-demo.pdf`]);
  });
});

describe('delete-account request handling', () => {
  it('deletes files, rows and the Auth user of the caller only', async () => {
    const { db, others } = await setup();
    const { deps, removed } = depsFor(db);
    // A user id in the body is ignored: the caller comes from the token.
    const result = await handleDeleteAccount({ ...CONFIRM, user_id: OTHER_USER }, deps);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ deleted: true, counts: { boards: 2, profiles: 1 } });
    expect(removed).toEqual([`${DEMO_USER}/plan-demo.pdf`]);
    expect(await snapshot(db)).toEqual(others);
    expect(await authUsers(db)).toEqual([OTHER_USER]);
  });

  it('rejects a missing or invalid login before touching anything', async () => {
    const { db } = await setup();
    const before = await snapshot(db);
    const { deps, removed } = depsFor(db, { userId: null });
    const result = await handleDeleteAccount(CONFIRM, deps);
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ error: { code: 'unauthorized' } });
    expect(removed).toEqual([]);
    expect(await snapshot(db)).toEqual(before);
    expect(await authUsers(db)).toEqual([DEMO_USER, OTHER_USER]);
  });

  it('rejects a request without the exact confirmation', async () => {
    const { db } = await setup();
    const before = await snapshot(db);
    const { deps, removed } = depsFor(db);
    for (const body of [
      null,
      {},
      'delete-my-account',
      { confirm: true },
      { confirm: 'yes' },
      { confirm: 'DELETE-MY-ACCOUNT' },
      { confirmation: DELETE_ACCOUNT_CONFIRMATION },
    ]) {
      const result = await handleDeleteAccount(body, deps);
      expect(result.status).toBe(400);
      expect(result.body).toMatchObject({ error: { code: 'confirmation_required' } });
    }
    expect(removed).toEqual([]);
    expect(await snapshot(db)).toEqual(before);
    expect(await authUsers(db)).toEqual([DEMO_USER, OTHER_USER]);
  });

  it('finishes on retry when the Auth user could not be deleted', async () => {
    const { db, others } = await setup();
    const lines: string[] = [];
    const broken = depsFor(db, {
      deleteAuthUser: async () => {
        throw new Error('auth service down');
      },
      log: (line) => lines.push(line),
    });
    const first = await handleDeleteAccount(CONFIRM, broken.deps);
    expect(first.status).toBe(500);
    expect(first.body).toMatchObject({ error: { code: 'delete_failed' } });
    expect(lines.join(' ')).toContain('failed at auth');
    // The data is already gone; the login still exists so the user can retry.
    expect(await snapshot(db)).toEqual(others);
    expect(await authUsers(db)).toEqual([DEMO_USER, OTHER_USER]);

    const retry = depsFor(db);
    const second = await handleDeleteAccount(CONFIRM, retry.deps);
    expect(second.status).toBe(200);
    expect(retry.removed).toEqual([]);
    expect(Object.values((second.body as { counts: Record<string, number> }).counts)).toEqual(
      [...ALL_TABLES, ...PRIVATE_TABLES].map(() => 0),
    );
    expect(await authUsers(db)).toEqual([OTHER_USER]);
    expect(await snapshot(db)).toEqual(others);
  });

  it('deletes nothing when the export files cannot be removed', async () => {
    const { db } = await setup();
    const before = await snapshot(db);
    const { deps } = depsFor(db, {
      removeFiles: async () => {
        throw new Error('storage down');
      },
    });
    expect((await handleDeleteAccount(CONFIRM, deps)).status).toBe(500);
    expect(await snapshot(db)).toEqual(before);
    expect(await authUsers(db)).toEqual([DEMO_USER, OTHER_USER]);
  });

  it('rolls back all rows when the database function fails midway', async () => {
    const { db } = await setup();
    const before = await snapshot(db);
    // Make the last delete of the function fail.
    await db.exec(`
      create function public.test_block_delete() returns trigger language plpgsql as
      $$ begin raise exception 'blocked'; end; $$;
      create trigger test_block before delete on public.profiles
        for each row execute function public.test_block_delete();
    `);
    const { deps } = depsFor(db);
    expect((await handleDeleteAccount(CONFIRM, deps)).status).toBe(500);
    expect(await snapshot(db)).toEqual(before);
  });

  it('lets the same e-mail join again, as a new and empty account', async () => {
    const { db, others } = await setup();
    const { rows } = await db.query<{ email: string }>(
      'select email from auth.users where id = $1',
      [DEMO_USER],
    );
    await db.query('delete from auth.users where id = $1', [DEMO_USER]);
    const again = '99999999-9999-4999-8999-999999999999';
    await db.query('insert into auth.users (id, email) values ($1, $2)', [again, rows[0]!.email]);
    const now = await snapshot(db);
    // Only what every new account starts with.
    expect(now.boards).toEqual(others.boards);
    expect(now.goal_nodes).toEqual(others.goal_nodes);
    expect(now.progress_logs).toEqual(others.progress_logs);
  });

  it('leaves nothing behind when only the Auth user is deleted (cascade safety net)', async () => {
    const { db, others } = await setup();
    await db.query('delete from auth.users where id = $1', [DEMO_USER]);
    expect(await snapshot(db)).toEqual(others);
  });
});

describe('leaving Kakao', () => {
  const KAKAO = [
    { provider: 'email', id: 'mail' },
    { provider: 'kakao', id: '1234', identity_data: { sub: '1234' } },
  ];
  const deps = (overrides: Partial<DeleteAccountDeps>): DeleteAccountDeps => ({
    userId: DEMO_USER,
    exportPaths: async () => [],
    removeFiles: async () => undefined,
    deleteData: async () => ({}),
    deleteAuthUser: async () => undefined,
    ...overrides,
  });

  it('asks Kakao for the member of the login only', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const send = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await kakaoUnlink(KAKAO, 'key', send)!();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('https://kapi.kakao.com/v1/user/unlink');
    expect(sent[0]!.init.headers).toMatchObject({ Authorization: 'KakaoAK key' });
    expect(sent[0]!.init.body).toBe('target_id_type=user_id&target_id=1234');
  });

  it('has nothing to do without a Kakao account or a key', () => {
    expect(kakaoUnlink(KAKAO, undefined)).toBeUndefined();
    expect(kakaoUnlink([KAKAO[0]!], 'key')).toBeUndefined();
    expect(kakaoUnlink(undefined, 'key')).toBeUndefined();
  });

  it('comes before the login is gone, and a failure there does not keep the account', async () => {
    const steps: string[] = [];
    const logs: string[] = [];
    const refuse = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
    const unlink = kakaoUnlink(KAKAO, 'secret-key', refuse)!;
    const result = await handleDeleteAccount(
      CONFIRM,
      deps({
        deleteData: async () => (steps.push('data'), {}),
        unlink: async () => {
          steps.push('kakao');
          await unlink();
        },
        deleteAuthUser: async () => void steps.push('auth'),
        log: (message) => logs.push(message),
      }),
    );
    expect(result.status).toBe(200);
    expect(steps).toEqual(['data', 'kakao', 'auth']);
    expect(logs).toEqual(['unlink failed: Kakao answered 401']);
  });
});
