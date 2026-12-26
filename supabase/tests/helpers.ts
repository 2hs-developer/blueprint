import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite, type Transaction } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const supabaseDir = join(here, '..');

export const DEMO_USER = '00000000-0000-4000-8000-000000000001';
export const OTHER_USER = '00000000-0000-4000-8000-000000000002';

export const ALL_TABLES = [
  'boards',
  'goal_nodes',
  'goal_relations',
  'board_views',
  'cells',
  'progress_logs',
  'profiles',
  'reminders',
  'mcp_tokens',
  'entitlements',
  'print_exports',
  'share_tokens',
  'ai_draft_requests',
  'goal_repeat_rules',
  'habit_checks',
  'plan_starts',
] as const;

const read = (...parts: string[]) => readFileSync(join(supabaseDir, ...parts), 'utf8');

export function migrationFiles(): string[] {
  return readdirSync(join(supabaseDir, 'migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

/**
 * A fresh in-process PostgreSQL with the Supabase stub, every migration and
 * (optionally) the seed applied — the local stand-in for `supabase db reset`.
 */
export async function createDatabase(options: { seed?: boolean } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(read('tests', 'supabase-stub.sql'));
  for (const file of migrationFiles()) await db.exec(read('migrations', file));
  if (options.seed ?? true) await db.exec(read('seed.sql'));
  await db.query('insert into auth.users (id, email) values ($1, $2)', [
    OTHER_USER,
    'other@blueprint.local',
  ]);
  return db;
}

type Role = 'authenticated' | 'anon' | 'service_role';

/**
 * Runs `fn` the way the API would for a signed-in user (or a visitor):
 * as a non-owner role with the user's id in the JWT claim. Always rolls back.
 */
export async function asRole<T>(
  db: PGlite,
  role: Role,
  userId: string | null,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  let failure: unknown;
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    await tx.exec(`set local role ${role}`);
    try {
      result = await fn(tx);
    } catch (error) {
      failure = error;
    }
    await tx.rollback();
  });
  if (failure) throw failure;
  return result as T;
}

export const asUser = <T>(db: PGlite, userId: string, fn: (tx: Transaction) => Promise<T>) =>
  asRole(db, 'authenticated', userId, fn);

/** Rows as JSON, the way the API returns them (ISO timestamps, plain dates). */
export async function rowsOf<T = Record<string, unknown>>(
  db: PGlite | Transaction,
  table: string,
  where = 'true',
  params: unknown[] = [],
): Promise<T[]> {
  const result = await db.query<{ row: T }>(
    `select to_jsonb(t) as row from public.${table} t where ${where}`,
    params,
  );
  return result.rows.map((item) => item.row);
}

export async function countOf(db: PGlite | Transaction, table: string): Promise<number> {
  const result = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return result.rows[0]?.n ?? 0;
}

export async function one<T>(
  db: PGlite | Transaction,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const result = await db.query<T>(sql, params);
  const row = result.rows[0];
  if (row === undefined) throw new Error(`no row: ${sql}`);
  return row;
}
