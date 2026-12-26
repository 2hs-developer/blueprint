import { placementsFromCells, projectMandalart } from '@blueprint/core';
import {
  BoardSchema,
  BoardViewSchema,
  CellSchema,
  GoalNodeSchema,
  GoalRelationSchema,
  GoalRepeatRuleSchema,
  HabitCheckSchema,
  ProfileSchema,
  ProgressLogSchema,
  ReminderSchema,
  type Board,
  type Cell,
  type GoalNode,
} from '@blueprint/shared-types';
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_TABLES, createDatabase, DEMO_USER, migrationFiles, rowsOf } from './helpers.js';

let db: PGlite;
let fullBoard: Board;
let sideBoard: Board;

beforeAll(async () => {
  db = await createDatabase();
  const boards = await rowsOf<Board>(db, 'boards', 'user_id = $1', [DEMO_USER]);
  fullBoard = boards.find((board) => board.title === '2027 나의 청사진') as Board;
  sideBoard = boards.find((board) => board.title === '2027 사이드 프로젝트') as Board;
});

describe('migrations and seed', () => {
  it('apply cleanly and create every table', async () => {
    expect(migrationFiles().length).toBeGreaterThanOrEqual(2);
    const tables = await db.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public'`,
    );
    expect(tables.rows.map((row) => row.tablename).sort()).toEqual([...ALL_TABLES].sort());
  });

  it('enable row level security with policies on every table', async () => {
    const result = await db.query<{ table: string; rls: boolean; policies: number }>(
      `select c.relname as table, c.relrowsecurity as rls,
              (select count(*)::int from pg_policies p
               where p.schemaname = 'public' and p.tablename = c.relname) as policies
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`,
    );
    expect(result.rows).toHaveLength(ALL_TABLES.length);
    for (const row of result.rows) {
      expect(row.rls, `${row.table} has RLS`).toBe(true);
      expect(row.policies, `${row.table} has policies`).toBeGreaterThan(0);
    }
  });

  it('keep an updated_at trigger on every editable table', async () => {
    const result = await db.query<{ table: string }>(
      `select c.relname as table from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where t.tgname like '%set_updated_at'`,
    );
    expect(result.rows.map((row) => row.table).sort()).toEqual([
      'board_views',
      'boards',
      'cells',
      'goal_nodes',
      'goal_relations',
      'plan_starts',
      'profiles',
      'reminders',
    ]);
    const before = await rowsOf<Board>(db, 'boards', 'id = $1', [fullBoard.id]);
    await db.query(`update public.boards set theme_color = '#2B59FF' where id = $1`, [
      fullBoard.id,
    ]);
    const after = await rowsOf<Board>(db, 'boards', 'id = $1', [fullBoard.id]);
    expect(Date.parse(after[0]!.updated_at)).toBeGreaterThanOrEqual(
      Date.parse(before[0]!.updated_at),
    );
  });
});

describe('rows match packages/shared-types', () => {
  it('parses every seeded row with the shared Zod schemas', async () => {
    const checks = [
      ['boards', BoardSchema],
      ['goal_nodes', GoalNodeSchema],
      ['goal_relations', GoalRelationSchema],
      ['board_views', BoardViewSchema],
      ['cells', CellSchema],
      ['progress_logs', ProgressLogSchema],
      ['profiles', ProfileSchema],
      ['reminders', ReminderSchema],
      ['goal_repeat_rules', GoalRepeatRuleSchema],
      ['habit_checks', HabitCheckSchema],
    ] as const;
    for (const [table, schema] of checks) {
      const rows = await rowsOf(db, table);
      expect(rows.length, `${table} has seed rows`).toBeGreaterThan(0);
      for (const row of rows) {
        const parsed = schema.strict().safeParse(row);
        expect(parsed.success, `${table}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
      }
    }
  });

  it('has the same columns as the schemas for tables without seed rows', async () => {
    const expected: Record<string, string[]> = {
      mcp_tokens: ['id', 'user_id', 'label', 'token_hash', 'scopes', 'last_used_at', 'created_at'],
      entitlements: [
        'id',
        'user_id',
        'tier',
        'feature_key',
        'feature_flags',
        'source',
        'status',
        'valid_from',
        'valid_until',
        'metadata',
        'created_at',
      ],
      print_exports: [
        'id',
        'user_id',
        'board_id',
        'view_id',
        'export_type',
        'preset',
        'include_qr',
        'qr_target_url',
        'status',
        'storage_path',
        'entitlement_id',
        'created_at',
        'expires_at',
      ],
      share_tokens: [
        'id',
        'user_id',
        'board_id',
        'view_id',
        'token_hash',
        'expires_at',
        'revoked_at',
        'created_at',
      ],
    };
    for (const [table, columns] of Object.entries(expected)) {
      const result = await db.query<{ column_name: string }>(
        `select column_name from information_schema.columns
         where table_schema = 'public' and table_name = $1`,
        [table],
      );
      expect(result.rows.map((row) => row.column_name).sort(), table).toEqual([...columns].sort());
    }
  });
});

describe('seed: full board', () => {
  let nodes: GoalNode[];
  let cells: Cell[];

  beforeAll(async () => {
    nodes = await rowsOf<GoalNode>(db, 'goal_nodes', 'board_id = $1', [fullBoard.id]);
    cells = await rowsOf<Cell>(db, 'cells', 'board_id = $1', [fullBoard.id]);
  });

  it('has 73 goals and 73 cells: 1 core + 8 sub + 64 action', () => {
    const count = (level: string) => nodes.filter((node) => node.level === level).length;
    expect([count('core'), count('sub'), count('action')]).toEqual([1, 8, 64]);
    expect(cells).toHaveLength(73);
    expect(new Set(cells.map((cell) => cell.goal_node_id)).size).toBe(73);
  });

  it('has one default mandalart view', async () => {
    const views = await rowsOf(db, 'board_views', 'board_id = $1', [fullBoard.id]);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ view_type: 'mandalart', is_default: true, config: {} });
  });

  it('keeps every cell equal to its goal node', () => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const cell of cells) {
      const node = byId.get(cell.goal_node_id)!;
      expect(cell).toMatchObject({
        level: node.level,
        title: node.title,
        memo: node.memo,
        color: node.color,
        status: node.status,
        progress_pct: node.progress_pct,
        target_date: node.target_date,
      });
    }
  });

  it('stores the same progress and layout that packages/core computes', () => {
    const projection = projectMandalart(nodes, placementsFromCells(cells));
    expect(projection.filled_cells).toBe(73);
    expect(projection.overflow).toEqual([]);
    const cellByGoal = new Map(cells.map((cell) => [cell.goal_node_id, cell]));
    for (const projected of projection.cells) {
      const stored = cellByGoal.get(projected.goal!.id)!;
      expect(stored.position_index).toBe(projected.position_index);
      expect(stored.progress_pct, projected.goal!.title).toBe(projected.progress_pct);
      expect(stored.status, projected.goal!.title).toBe(projected.status);
    }
    // 건강 (area 0) is finished; the board is in progress.
    expect(projection.areas[0]!.achievement_pct).toBe(100);
    expect(projection.achievement_pct).toBeGreaterThan(0);
    expect(projection.achievement_pct).toBeLessThan(100);
  });

  it('logs direct input only, including the change made through MCP', async () => {
    const logs = await db.query<{ level: string; source: string; n: number }>(
      `select g.level, l.source, count(*)::int as n
       from public.progress_logs l join public.goal_nodes g on g.id = l.goal_node_id
       where g.board_id = $1 group by g.level, l.source`,
      [fullBoard.id],
    );
    expect(logs.rows.every((row) => row.level === 'action')).toBe(true);
    expect(logs.rows.find((row) => row.source === 'mcp')?.n).toBe(1);
    const book = nodes.find((node) => node.title === '책 24권 읽기')!;
    expect(book).toMatchObject({ progress_pct: 50, updated_by: 'ai_mcp' });
  });

  it('fills goal_node_id on a reminder addressed by cell', async () => {
    const reminders = await rowsOf<{ cell_id: string; goal_node_id: string }>(db, 'reminders');
    expect(reminders).toHaveLength(1);
    const cell = cells.find((item) => item.id === reminders[0]!.cell_id)!;
    expect(reminders[0]!.goal_node_id).toBe(cell.goal_node_id);
  });
});

describe('seed: partly filled board', () => {
  it('has rows only for filled squares and mixes direct and calculated progress', async () => {
    const nodes = await rowsOf<GoalNode>(db, 'goal_nodes', 'board_id = $1', [sideBoard.id]);
    const cells = await rowsOf<Cell>(db, 'cells', 'board_id = $1', [sideBoard.id]);
    expect(nodes).toHaveLength(1 + 3 + 5);
    expect(cells).toHaveLength(9);

    const projection = projectMandalart(nodes, placementsFromCells(cells));
    expect(projection.cells).toHaveLength(73);
    expect(projection.filled_cells).toBe(9);

    const byTitle = (title: string) => nodes.find((node) => node.title === title)!;
    // 기획: (100 + 40 + 0) / 8 = 17.5 -> 18
    expect(byTitle('기획')).toMatchObject({ progress_pct: 18, status: 'in_progress' });
    expect(byTitle('개발')).toMatchObject({ progress_pct: 0, status: 'todo' });
    // 출시 준비 has no actions, so its value was entered directly.
    expect(byTitle('출시 준비')).toMatchObject({ progress_pct: 20, status: 'in_progress' });
    // core: (17.5 + 0 + 20) / 8 = 4.6875 -> 5
    expect(byTitle('나만의 서비스 출시하기').progress_pct).toBe(5);
    for (const cell of projection.cells) {
      if (cell.goal) expect(cell.goal.progress_pct, cell.goal.title).toBe(cell.progress_pct);
    }
  });
});
