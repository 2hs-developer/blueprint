import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createDatabase, DEMO_USER, one, OTHER_USER } from './helpers.js';

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase();
});

describe('MCP tokens', () => {
  it('create_mcp_token returns the token once and stores only its hash', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const { r } = await one<{ r: { id: string; token: string; scopes: string[] } }>(
        tx,
        `select public.create_mcp_token('Claude') as r`,
      );
      expect(r.token).toMatch(/^bp_[0-9a-f]{64}$/);
      expect(r.scopes).toEqual(['read', 'write']);
      const row = await one<Record<string, unknown>>(
        tx,
        `select * from public.mcp_tokens where id = $1`,
        [r.id],
      );
      expect(row).toMatchObject({ user_id: DEMO_USER, label: 'Claude', last_used_at: null });
      expect(JSON.stringify(row)).not.toContain(r.token);
      expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  it('validates the label, the scopes and the limit of 10 tokens', async () => {
    const bad = [
      [`select public.create_mcp_token('  ')`, /invalid_label/],
      [`select public.create_mcp_token('x', array['admin'])`, /invalid_scopes/],
      [`select public.create_mcp_token('x', array[]::text[])`, /invalid_scopes/],
    ] as const;
    for (const [sql, message] of bad) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow(message);
    }
    await expect(
      asUser(db, DEMO_USER, async (tx) => {
        for (let i = 0; i < 11; i += 1)
          await tx.query(`select public.create_mcp_token($1)`, [`t${i}`]);
      }),
    ).rejects.toThrow(/too_many_tokens/);
  });

  it('mcp_authenticate finds the owner by hash and records the use', async () => {
    const issued = await one<{ r: { id: string; token: string } }>(
      db,
      `select public.mcp_issue_token($1, 'script') as r`,
      [OTHER_USER],
    );
    const found = await one<{ r: Record<string, unknown> | null }>(
      db,
      `select public.mcp_authenticate(app.hash_token($1)) as r`,
      [issued.r.token],
    );
    expect(found.r).toMatchObject({
      user_id: OTHER_USER,
      token_id: issued.r.id,
      scopes: ['read', 'write'],
    });
    const missing = await db.query(`select public.mcp_authenticate('nope') as r`);
    expect(missing.rows[0]).toEqual({ r: null });
    const used = await one<{ last_used_at: string | null }>(
      db,
      `select last_used_at from public.mcp_tokens where id = $1`,
      [issued.r.id],
    );
    expect(used.last_used_at).not.toBeNull();
  });

  it('only the server may call the mcp_* functions', async () => {
    const calls = [
      `select public.mcp_authenticate('x')`,
      `select public.mcp_issue_token('${DEMO_USER}', 'x')`,
      `select public.mcp_list_boards('${DEMO_USER}')`,
      `select public.mcp_get_board('${DEMO_USER}', '${DEMO_USER}')`,
      `select public.mcp_create_board('${DEMO_USER}', 't', 2027, 'c')`,
      `select public.mcp_upsert_cell('${DEMO_USER}', '${DEMO_USER}', '{}')`,
      `select public.mcp_update_progress('${DEMO_USER}', '${DEMO_USER}', 1)`,
      `select public.mcp_create_reminder('${DEMO_USER}', '${DEMO_USER}', '${DEMO_USER}', 'm', 'r', now())`,
    ];
    for (const sql of calls) {
      for (const role of ['authenticated', 'anon'] as const) {
        await expect(
          asRole(db, role, role === 'anon' ? null : OTHER_USER, (tx) => tx.query(sql)),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
      }
    }
    await expect(
      asRole(db, 'anon', null, (tx) => tx.query(`select public.create_mcp_token('x')`)),
    ).rejects.toThrow(/permission denied/);
  });
});
