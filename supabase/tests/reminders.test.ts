import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_REMINDER_SETTINGS,
  ReminderSchema,
  ReminderSettingsSchema,
  type Cell,
  type GoalNode,
  type ProgressLog,
  type Reminder,
} from '@blueprint/shared-types';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  asRole,
  asUser,
  createDatabase,
  DEMO_USER,
  migrationFiles,
  OTHER_USER,
  rowsOf,
} from './helpers.js';

// Migration 20261226000600 (reminder choices on profiles) and the access the
// reminder and widget code in packages/client relies on.

const MIGRATION = '20261226000600_reminder_settings.sql';
const supabaseDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts: string[]) => readFileSync(join(supabaseDir, ...parts), 'utf8');

let db: PGlite;
let action: Cell;

const changed = async (tx: Transaction, sql: string, params: unknown[] = []) =>
  (await tx.query(sql, params)).affectedRows ?? 0;

beforeAll(async () => {
  db = await createDatabase();
  action = (
    await rowsOf<Cell>(
      db,
      'cells',
      `level = 'action' and progress_pct = 0
       and board_id = (select id from public.boards where title = '2027 나의 청사진')
       and not exists (select 1 from public.goal_repeat_rules r where r.goal_node_id = t.goal_node_id)`,
    )
  )[0] as Cell;
});

describe('reminder settings on profiles', () => {
  it('are off by default and match the shared defaults', async () => {
    const [row] = await rowsOf(db, 'profiles', 'user_id = $1', [DEMO_USER]);
    expect(ReminderSettingsSchema.parse(row)).toEqual(DEFAULT_REMINDER_SETTINGS);
  });

  it('are added without changing or dropping existing rows', async () => {
    const old = new PGlite();
    await old.exec(read('tests', 'supabase-stub.sql'));
    for (const file of migrationFiles().filter((name) => name < MIGRATION)) {
      await old.exec(read('migrations', file));
    }
    await old.exec(read('seed.sql'));
    const before = await rowsOf<Record<string, unknown>>(old, 'profiles');
    const reminders = await rowsOf(old, 'reminders');
    expect(before).toHaveLength(1);
    await old.exec(read('migrations', MIGRATION));
    expect(await rowsOf(old, 'profiles')).toEqual([{ ...before[0], ...DEFAULT_REMINDER_SETTINGS }]);
    expect(await rowsOf(old, 'reminders')).toEqual(reminders);
  });

  it('can be changed by their owner, on a new profile too', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      expect(
        await changed(
          tx,
          `update public.profiles set reminders_enabled = true, reminder_quiet_start_min = 0,
           reminder_quiet_end_min = 1439, reminder_daily_max = 3 where user_id = $1`,
          [DEMO_USER],
        ),
      ).toBe(1);
    });
    await asUser(db, OTHER_USER, async (tx) => {
      expect(
        await changed(
          tx,
          `insert into public.profiles (user_id, reminders_enabled) values ($1, true)`,
          [OTHER_USER],
        ),
      ).toBe(1);
      expect(await rowsOf(tx, 'profiles')).toMatchObject([
        { user_id: OTHER_USER, reminders_enabled: true, onboarded_at: null },
      ]);
    });
  });

  it('refuse values out of range', async () => {
    for (const change of [
      'reminder_daily_max = 0',
      'reminder_daily_max = 4',
      'reminder_quiet_start_min = -1',
      'reminder_quiet_end_min = 1440',
      'reminders_enabled = null',
    ]) {
      await expect(
        asUser(db, DEMO_USER, (tx) => tx.query(`update public.profiles set ${change}`)),
        change,
      ).rejects.toThrow(/violates/);
    }
  });

  it('cannot be read or changed by another user or a visitor', async () => {
    await asUser(db, OTHER_USER, async (tx) => {
      expect(await rowsOf(tx, 'profiles')).toEqual([]);
      expect(await changed(tx, `update public.profiles set reminders_enabled = true`)).toBe(0);
    });
    for (const sql of [
      `select reminders_enabled from public.profiles`,
      `update public.profiles set reminders_enabled = true`,
    ]) {
      await expect(asRole(db, 'anon', null, (tx) => tx.query(sql))).rejects.toThrow(
        /permission denied/,
      );
    }
    // The new grant did not open the other columns.
    await expect(
      asUser(db, DEMO_USER, (tx) => tx.query(`update public.profiles set created_at = now()`)),
    ).rejects.toThrow(/permission denied/);
  });

  it('go away with the account', async () => {
    await asRole(db, 'service_role', null, async (tx) => {
      await tx.query(`select public.account_delete_data($1)`, [DEMO_USER]);
      expect(await rowsOf(tx, 'profiles', 'user_id = $1', [DEMO_USER])).toEqual([]);
      expect(await rowsOf(tx, 'reminders', 'user_id = $1', [DEMO_USER])).toEqual([]);
    });
  });
});

describe('reminder rows', () => {
  it('an answer to a rule reminder can be stored by goal, without a cell', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(
        `insert into public.reminders
           (user_id, board_id, goal_node_id, message, reason_context, scheduled_for, status)
         values ($1, $2, $3, '오늘까지예요', null, now(), 'dismissed')`,
        [DEMO_USER, action.board_id, action.goal_node_id],
      );
      const rows = await rowsOf<Reminder>(
        tx,
        'reminders',
        'goal_node_id = $1 and cell_id is null',
        [action.goal_node_id],
      );
      expect(rows).toHaveLength(1);
      expect(ReminderSchema.parse(rows[0])).toMatchObject({ status: 'dismissed' });
    });
  });

  it('the owner can mark one shown; another user sees and changes none', async () => {
    const sql = `update public.reminders set status = 'sent', scheduled_for = now()`;
    await asUser(db, DEMO_USER, async (tx) => expect(await changed(tx, sql)).toBe(1));
    await asUser(db, OTHER_USER, async (tx) => {
      expect(await rowsOf(tx, 'reminders')).toEqual([]);
      expect(await changed(tx, sql)).toBe(0);
    });
    await expect(
      asUser(db, OTHER_USER, (tx) =>
        tx.query(
          `insert into public.reminders (user_id, board_id, goal_node_id, message, scheduled_for, status)
           values ($1, $2, $3, 'x', now(), 'accepted')`,
          [OTHER_USER, action.board_id, action.goal_node_id],
        ),
      ),
    ).rejects.toThrow(/foreign key|row-level security/);
  });
});

describe('one tap from a widget', () => {
  it('completes and undoes a goal with source widget', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      await tx.query(
        `select public.update_progress(p_cell_id => $1, p_status => 'done', p_source => 'widget')`,
        [action.id],
      );
      await tx.query(
        `select public.update_progress(p_cell_id => $1, p_progress_pct => 0, p_status => 'todo',
           p_source => 'widget', p_is_undo => true)`,
        [action.id],
      );
      const [goal] = await rowsOf<GoalNode>(tx, 'goal_nodes', 'id = $1', [action.goal_node_id]);
      expect(goal).toMatchObject({ progress_pct: 0, status: 'todo' });
      const logs = await rowsOf<ProgressLog>(tx, 'progress_logs', 'goal_node_id = $1', [
        action.goal_node_id,
      ]);
      expect(logs.map((l) => [l.source, l.new_pct, l.is_undo]).sort()).toEqual([
        ['widget', 0, true],
        ['widget', 100, false],
      ]);
    });
  });

  it('checks and unchecks a habit with source widget', async () => {
    await asUser(db, DEMO_USER, async (tx) => {
      const day = new Date().toISOString().slice(0, 10);
      await tx.query(`select public.set_goal_repeat($1, '{"kind":"daily"}', $2::date, 'app')`, [
        action.goal_node_id,
        day,
      ]);
      const check = (on: boolean) =>
        tx.query(
          `select public.set_habit_check(p_goal_id => $1, p_date => $2::date, p_checked => $3,
             p_source => 'widget')`,
          [action.goal_node_id, day, on],
        );
      const checks = () => rowsOf(tx, 'habit_checks', 'goal_node_id = $1', [action.goal_node_id]);
      await check(true);
      expect(await checks()).toMatchObject([{ check_date: day, source: 'widget' }]);
      await check(false);
      expect(await checks()).toEqual([]);
    });
  });

  it('refuses another user and a visitor', async () => {
    const calls: [string, unknown[]][] = [
      [`select public.update_progress($1, null, 'done', null, 'widget')`, [action.id]],
      [`select public.set_habit_check($1, '2027-01-01', true, 'widget')`, [action.goal_node_id]],
    ];
    for (const [sql, params] of calls) {
      await expect(asUser(db, OTHER_USER, (tx) => tx.query(sql, params))).rejects.toThrow(
        /not_found/,
      );
      await expect(asRole(db, 'anon', null, (tx) => tx.query(sql, params))).rejects.toThrow(
        /permission denied/,
      );
    }
  });
});
