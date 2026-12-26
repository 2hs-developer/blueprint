import type { PGlite, Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, countOf, createDatabase, DEMO_USER, one, OTHER_USER } from './helpers.js';

// 20261226000900: limits counted in one place. Two calls at the same moment
// are not covered: PGlite has one connection. Where a function takes a lock
// for that, the test looks the lock up.

let db: PGlite;
let goal: { id: string; goal_node_id: string };

beforeAll(async () => {
  db = await createDatabase({ seed: false });
  await db.query('insert into auth.users (id, email) values ($1, $2)', [DEMO_USER, 'demo@x.local']);
  await db.query(
    `select app.create_board($1, 'b', 2027, '핵심', '[{"title": "영역", "actions": ["하나"]}]', 'user')`,
    [DEMO_USER],
  );
  goal = await one(db, `select id, goal_node_id from public.cells where level = 'action'`);
});

const DAILY = JSON.stringify({ kind: 'daily' });

/** Runs as the database owner and undoes everything. */
async function undone(fn: (tx: Transaction) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    await fn(tx);
    await tx.rollback();
  });
}

async function refusal(tx: Transaction, sql: string, params: unknown[]): Promise<string> {
  await tx.exec('savepoint attempt');
  try {
    await tx.query(sql, params);
  } catch (error) {
    await tx.exec('rollback to savepoint attempt');
    return (error as Error).message;
  }
  throw new Error('not refused');
}

const fillHistory = (tx: Transaction, count: number) =>
  tx.query(
    `insert into public.progress_logs (goal_node_id, previous_pct, new_pct, source)
     select $1, 0, 10, 'web' from generate_series(1, $2::int)`,
    [goal.goal_node_id, count],
  );

const locksHeld = async (tx: Transaction, user: string, n: number) =>
  (
    await one<{ n: number }>(
      tx,
      `select count(*)::int as n from pg_locks
       where locktype = 'advisory'
         and (classid::bigint << 32 | objid::bigint) = hashtextextended($1, $2)`,
      [user, n],
    )
  ).n;

describe('the hourly history limit holds for every writer', () => {
  it('applies to a repeat that changes the percentage, and to taking a check back', async () => {
    await undone(async (tx) => {
      const app = (sql: string) => `select ${sql}`;
      await tx.query(app(`app.update_progress($1, $2, 40, null, null, 'web')`), [
        DEMO_USER,
        goal.id,
      ]);
      await fillHistory(tx, 599);
      const repeat = app(`app.set_goal_repeat($1, $2, $3, date '2026-12-01', 'web')`);
      const args = [DEMO_USER, goal.goal_node_id, DAILY];
      expect(await refusal(tx, repeat, args)).toMatch(/^too_many_progress_updates/);
      // Refused as a whole: the goal is not a habit now.
      expect(await countOf(tx, 'goal_repeat_rules')).toBe(0);
    });
    await undone(async (tx) => {
      await tx.query(`select app.set_goal_repeat($1, $2, $3, date '2026-12-01', 'web')`, [
        DEMO_USER,
        goal.goal_node_id,
        DAILY,
      ]);
      const check = `select app.set_habit_check($1, $2, date '2026-12-02', $3, 'web')`;
      await tx.query(check, [DEMO_USER, goal.goal_node_id, true]);
      await fillHistory(tx, 598);
      await tx.query(check, [DEMO_USER, goal.goal_node_id, false]);
      expect(await refusal(tx, check, [DEMO_USER, goal.goal_node_id, true])).toMatch(
        /^too_many_progress_updates/,
      );
    });
  });

  it('lets a full plan of 64 repeats start, even when the history is used up', async () => {
    const subs = Array.from({ length: 8 }, (_, s) => ({
      title: `s${s}`,
      actions: Array.from({ length: 8 }, (_, a) => `a${a}`),
    }));
    const repeats = subs.flatMap((sub, s) =>
      sub.actions.map((_, action) => ({ sub: s, action, rule: { kind: 'daily' } })),
    );
    await undone(async (tx) => {
      await fillHistory(tx, 600);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [DEMO_USER]);
      await tx.exec('set local role authenticated');
      await tx.query(
        `select public.create_board('p', 2027, '핵심', $1, p_repeats => $2,
           p_repeats_from => date '2027-01-01')`,
        [JSON.stringify(subs), JSON.stringify(repeats)],
      );
      expect(await countOf(tx, 'goal_repeat_rules')).toBe(64);
    });
  });
});

describe('the total of AI drafts', () => {
  const claim = async (tx: Transaction, user: string, total: number) =>
    (
      await one<{ ok: boolean }>(
        tx,
        `select public.ai_claim_draft($1, 10, interval '1 day', $2) as ok`,
        [user, total],
      )
    ).ok;

  it('stays when an account is deleted, and names nobody', async () => {
    await undone(async (tx) => {
      expect(await claim(tx, OTHER_USER, 2)).toBe(true);
      expect(await claim(tx, OTHER_USER, 2)).toBe(true);
      await tx.query(`select public.account_delete_data($1)`, [OTHER_USER]);
      await tx.query(`delete from auth.users where id = $1`, [OTHER_USER]);
      expect(await countOf(tx, 'ai_draft_requests')).toBe(0);
      expect(await claim(tx, DEMO_USER, 2)).toBe(false);
      const columns = await tx.query<{ column_name: string }>(
        `select column_name from information_schema.columns
         where table_schema = 'app' and table_name = 'ai_draft_totals' order by 1`,
      );
      expect(columns.rows.map((row) => row.column_name)).toEqual(['hour', 'used']);
    });
  });

  it('frees up after the window and removes old hours', async () => {
    await undone(async (tx) => {
      await tx.query(
        `insert into app.ai_draft_totals (hour, used) values
           (date_trunc('hour', now()) - interval '26 hours', 5),
           (date_trunc('hour', now()) - interval '40 days', 5)`,
      );
      expect(await claim(tx, DEMO_USER, 1)).toBe(true);
      expect(await claim(tx, DEMO_USER, 1)).toBe(false);
      const hours = await tx.query(`select hour from app.ai_draft_totals`);
      expect(hours.rows).toHaveLength(2);
    });
  });
});

describe('MCP and REST usage per user', () => {
  const authenticate = async (tx: Transaction, token: string, calls?: number) =>
    (
      await one<{ r: { user_id: string; retry_after: number | null } }>(
        tx,
        calls === undefined
          ? `select public.mcp_authenticate(app.hash_token($1)) as r`
          : `select public.mcp_authenticate(app.hash_token($1), ${calls}) as r`,
        [token],
      )
    ).r;
  const issue = async (tx: Transaction, user: string) =>
    (
      await one<{ r: { token: string } }>(
        tx,
        `select app.issue_mcp_token($1, 't', array['read']) as r`,
        [user],
      )
    ).r.token;

  it('allows 120 requests a minute over all tokens of a user', async () => {
    await undone(async (tx) => {
      const [first, second, other] = [
        await issue(tx, DEMO_USER),
        await issue(tx, DEMO_USER),
        await issue(tx, OTHER_USER),
      ];
      expect((await authenticate(tx, first, 119)).retry_after).toBeNull();
      expect((await authenticate(tx, second)).retry_after).toBeNull();
      const limited = await authenticate(tx, second);
      // The owner is still named, for a server that does not know retry_after.
      expect(limited.user_id).toBe(DEMO_USER);
      expect(limited.retry_after).toBeGreaterThanOrEqual(1);
      expect(limited.retry_after).toBeLessThanOrEqual(60);
      expect((await authenticate(tx, other)).retry_after).toBeNull();
      // A new minute.
      await tx.query(`update app.mcp_usage set minute_start = minute_start - interval '1 minute'`);
      expect((await authenticate(tx, first)).retry_after).toBeNull();
    });
  });

  it('allows 2000 requests an hour, and refuses any number at once above that', async () => {
    await undone(async (tx) => {
      const token = await issue(tx, DEMO_USER);
      expect((await authenticate(tx, token, 2147483647)).retry_after).toBeGreaterThan(0);
      expect((await authenticate(tx, token)).retry_after).toBeNull();
      await tx.query(`update app.mcp_usage set hour_used = 2000, minute_used = 0`);
      const { retry_after } = await authenticate(tx, token);
      expect(retry_after).toBeGreaterThanOrEqual(1);
      expect(retry_after).toBeLessThanOrEqual(3600);
      await tx.query(`update app.mcp_usage set hour_start = hour_start - interval '1 hour'`);
      expect((await authenticate(tx, token)).retry_after).toBeNull();
    });
  });

  it('allows 600 cell writes an hour through the MCP function, not counting refused ones', async () => {
    await undone(async (tx) => {
      const { board_id } = await one<{ board_id: string }>(
        tx,
        `select board_id from public.cells where id = $1`,
        [goal.id],
      );
      const write = `select public.mcp_upsert_cell($1, $2, $3, $4)`;
      const args = (fields: unknown) => [DEMO_USER, board_id, JSON.stringify(fields), goal.id];
      await tx.query(write, args({ title: '하나' }));
      await tx.query(`update app.mcp_usage set cells_used = 599`);
      expect(await refusal(tx, write, args({ nope: 1 }))).not.toMatch(/too_many/);
      await tx.query(write, args({ title: '둘' }));
      expect(await refusal(tx, write, args({ title: '셋' }))).toMatch(/^too_many_cell_updates/);
      await tx.query(`update app.mcp_usage set cells_start = cells_start - interval '1 hour'`);
      await tx.query(write, args({ title: '넷' }));
    });
  });

  it('goes with the account', async () => {
    await undone(async (tx) => {
      await authenticate(tx, await issue(tx, OTHER_USER));
      const { counts } = await one<{ counts: Record<string, number> }>(
        tx,
        `select public.account_delete_data($1) as counts`,
        [OTHER_USER],
      );
      expect(counts.mcp_usage).toBe(1);
      expect((await tx.query(`select 1 from app.mcp_usage`)).rows).toEqual([]);
    });
  });

  it('is closed to every API role', async () => {
    for (const role of ['anon', 'authenticated', 'service_role'] as const) {
      const user = role === 'authenticated' ? DEMO_USER : null;
      for (const table of ['mcp_usage', 'ai_draft_totals']) {
        await expect(
          asRole(db, role, user, (tx) => tx.query(`select * from app.${table}`)),
          `${role} ${table}`,
        ).rejects.toThrow(/permission denied/);
      }
    }
    await expect(
      asUser(db, DEMO_USER, (tx) => tx.query(`select public.mcp_authenticate('x', 1)`)),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('making an MCP token', () => {
  it('takes turns per user, so the limit of 10 holds', async () => {
    await undone(async (tx) => {
      expect(await locksHeld(tx, DEMO_USER, 28)).toBe(0);
      for (let i = 0; i < 10; i += 1) {
        await tx.query(`select app.issue_mcp_token($1, 't', null)`, [DEMO_USER]);
      }
      expect(await locksHeld(tx, DEMO_USER, 28)).toBe(1);
      expect(await locksHeld(tx, OTHER_USER, 28)).toBe(0);
      expect(await refusal(tx, `select app.issue_mcp_token($1, 't', null)`, [DEMO_USER])).toMatch(
        /^too_many_tokens/,
      );
    });
  });
});
