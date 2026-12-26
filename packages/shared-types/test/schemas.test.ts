import { describe, expect, it } from 'vitest';
import {
  BoardViewSchema,
  CreateBoardInputSchema,
  GoalNodeSchema,
  MANDALART_ACTION_COUNT,
  MANDALART_SLOT_POSITIONS,
  MANDALART_TOTAL_CELLS,
  MCP_TOOL_NAMES,
  ProgressLogSchema,
  RepeatRuleInputSchema,
  SetGoalRepeatInputSchema,
  SetHabitCheckInputSchema,
  GoalRepeatRuleSchema,
  HabitCheckSchema,
  UpdateProgressInputSchema,
  UpsertCellInputSchema,
  ViewTypeSchema,
} from '../src/index.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = '2027-01-01T09:00:00+09:00';

const goalNode = {
  id: id(1),
  user_id: id(2),
  board_id: id(3),
  parent_goal_id: null,
  level: 'core',
  title: '2027 나의 청사진',
  memo: null,
  status: 'todo',
  progress_pct: 0,
  target_date: null,
  period: 'year',
  color: null,
  position_index: 0,
  created_at: now,
  updated_at: now,
  updated_by: 'user',
};

describe('constants', () => {
  it('counts 73 cells: 1 core + 8 sub + 64 action', () => {
    expect(MANDALART_ACTION_COUNT).toBe(64);
    expect(MANDALART_TOTAL_CELLS).toBe(73);
    expect(MANDALART_SLOT_POSITIONS).toHaveLength(8);
    expect(MANDALART_SLOT_POSITIONS).not.toContain(4);
  });

  it('fixes the seven Phase 1 MCP tool names', () => {
    expect(MCP_TOOL_NAMES).toEqual([
      'list_boards',
      'get_board',
      'create_board',
      'upsert_cell',
      'update_progress',
      'get_stale_or_focus_goals',
      'create_contextual_reminder',
    ]);
  });
});

describe('goal graph schemas are view independent', () => {
  it('accepts a goal node without any view coordinate', () => {
    expect(GoalNodeSchema.parse(goalNode)).toEqual(goalNode);
    expect(Object.keys(GoalNodeSchema.shape)).not.toContain('parent_cell_id');
  });

  it('rejects progress outside 0..100 and non-integers', () => {
    expect(GoalNodeSchema.safeParse({ ...goalNode, progress_pct: 101 }).success).toBe(false);
    expect(GoalNodeSchema.safeParse({ ...goalNode, progress_pct: -1 }).success).toBe(false);
    expect(GoalNodeSchema.safeParse({ ...goalNode, progress_pct: 50.5 }).success).toBe(false);
  });

  it('keeps layout in board_views.config for every view type', () => {
    for (const view_type of ViewTypeSchema.options) {
      const view = {
        id: id(10),
        board_id: id(3),
        user_id: id(2),
        view_type,
        title: 'view',
        is_default: view_type === 'mandalart',
        config: {},
        created_at: now,
        updated_at: now,
      };
      expect(BoardViewSchema.parse(view).view_type).toBe(view_type);
    }
  });

  it('requires goal_node_id on progress logs and allows a null cell_id', () => {
    const log = {
      id: id(20),
      cell_id: null,
      goal_node_id: id(1),
      delta_note: null,
      previous_pct: 0,
      new_pct: 40,
      source: 'mcp',
      habit_date: null,
      habit_checked: null,
      is_undo: false,
      logged_at: now,
    };
    expect(ProgressLogSchema.parse(log)).toEqual(log);
    expect(ProgressLogSchema.parse({ ...log, is_undo: true }).is_undo).toBe(true);
    expect(ProgressLogSchema.parse({ ...log, is_undo: null }).is_undo).toBeNull();
    // Rows read before the habits and integration migrations lack their columns.
    const legacy: Record<string, unknown> = { ...log };
    delete legacy.habit_date;
    delete legacy.habit_checked;
    delete legacy.is_undo;
    expect(ProgressLogSchema.parse(legacy)).toEqual(log);
    expect(ProgressLogSchema.safeParse({ ...log, goal_node_id: null }).success).toBe(false);
  });
});

describe('habits', () => {
  it('accepts the three kinds of repeat rule and nothing else', () => {
    const good = [
      { kind: 'daily' },
      { kind: 'weekdays', weekdays: [1, 3, 5] },
      { kind: 'weekdays', weekdays: [1, 2, 3, 4, 5, 6, 7] },
      { kind: 'weekly_count', times_per_week: 1 },
      { kind: 'weekly_count', times_per_week: 7 },
    ];
    for (const rule of good) expect(RepeatRuleInputSchema.parse(rule)).toEqual(rule);
    const bad = [
      { kind: 'monthly' },
      { kind: 'weekdays' },
      { kind: 'weekdays', weekdays: [] },
      { kind: 'weekdays', weekdays: [0] },
      { kind: 'weekdays', weekdays: [8] },
      { kind: 'weekdays', weekdays: [1, 1] },
      { kind: 'weekly_count' },
      { kind: 'weekly_count', times_per_week: 0 },
      { kind: 'weekly_count', times_per_week: 8 },
      { kind: 'weekly_count', times_per_week: 2.5 },
    ];
    for (const rule of bad) {
      expect(RepeatRuleInputSchema.safeParse(rule).success, JSON.stringify(rule)).toBe(false);
    }
  });

  it('takes local calendar dates, not timestamps', () => {
    const check = { goal_id: id(1), date: '2027-01-04', checked: true };
    expect(SetHabitCheckInputSchema.parse(check)).toEqual(check);
    expect(SetHabitCheckInputSchema.safeParse({ ...check, date: now }).success).toBe(false);
    expect(SetHabitCheckInputSchema.safeParse({ ...check, date: '2027-02-30' }).success).toBe(
      false,
    );
    const set = { goal_id: id(1), rule: { kind: 'daily' }, effective_from: '2027-01-04' };
    expect(SetGoalRepeatInputSchema.parse(set)).toEqual(set);
    expect(SetGoalRepeatInputSchema.parse({ goal_id: id(1), rule: null })).toEqual({
      goal_id: id(1),
      rule: null,
    });
    expect(
      SetGoalRepeatInputSchema.safeParse({ goal_id: id(1), rule: { kind: 'daily' } }).success,
    ).toBe(false);
  });

  it('keeps rules and checks on the goal, with no view coordinate', () => {
    const rule = {
      id: id(30),
      user_id: id(2),
      board_id: id(3),
      goal_node_id: id(1),
      effective_from: '2027-01-04',
      kind: 'weekly_count',
      weekdays: null,
      times_per_week: 3,
      created_at: now,
    };
    expect(GoalRepeatRuleSchema.parse(rule)).toEqual(rule);
    const check = {
      id: id(31),
      user_id: id(2),
      board_id: id(3),
      goal_node_id: id(1),
      check_date: '2027-01-04',
      source: 'widget',
      created_at: now,
    };
    expect(HabitCheckSchema.parse(check)).toEqual(check);
    for (const schema of [GoalRepeatRuleSchema, HabitCheckSchema]) {
      expect(Object.keys(schema.shape)).toContain('goal_node_id');
      expect(Object.keys(schema.shape)).not.toContain('cell_id');
    }
  });
});

describe('MCP tool inputs', () => {
  it('create_board takes sub goals with optional action titles', () => {
    const input = {
      title: '2027 나의 청사진',
      year: 2027,
      core_goal: '균형 잡힌 한 해',
      sub_goals: [{ title: '건강', actions: ['주 3회 운동', '매일 물 1.5L'] }, { title: '독서' }],
    };
    expect(CreateBoardInputSchema.parse(input)).toEqual(input);
  });

  it('create_board rejects more than 8 sub goals or 8 actions', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ title: `g${i}` }));
    expect(
      CreateBoardInputSchema.safeParse({ title: 't', year: 2027, core_goal: 'c', sub_goals: nine })
        .success,
    ).toBe(false);
    expect(
      CreateBoardInputSchema.safeParse({
        title: 't',
        year: 2027,
        core_goal: 'c',
        sub_goals: [{ title: 's', actions: Array.from({ length: 9 }, (_, i) => `a${i}`) }],
      }).success,
    ).toBe(false);
  });

  it('upsert_cell addresses a cell by id or by position', () => {
    expect(
      UpsertCellInputSchema.safeParse({ board_id: id(3), cell_id: id(5), fields: { title: 'x' } })
        .success,
    ).toBe(true);
    expect(
      UpsertCellInputSchema.safeParse({
        board_id: id(3),
        level: 'action',
        parent_id: id(5),
        position_index: 0,
        fields: { title: 'x' },
      }).success,
    ).toBe(true);
  });

  it('upsert_cell keeps the center position for the parent goal', () => {
    const base = { board_id: id(3), fields: { title: 'x' } };
    expect(
      UpsertCellInputSchema.safeParse({
        ...base,
        level: 'sub',
        parent_id: id(5),
        position_index: 4,
      }).success,
    ).toBe(false);
    expect(
      UpsertCellInputSchema.safeParse({ ...base, level: 'core', position_index: 4 }).success,
    ).toBe(true);
    expect(
      UpsertCellInputSchema.safeParse({ ...base, level: 'core', position_index: 0 }).success,
    ).toBe(false);
    expect(
      UpsertCellInputSchema.safeParse({ ...base, level: 'action', position_index: 1 }).success,
    ).toBe(false);
  });

  it('update_progress needs a percentage or a status', () => {
    expect(UpdateProgressInputSchema.safeParse({ cell_id: id(5) }).success).toBe(false);
    expect(UpdateProgressInputSchema.safeParse({ cell_id: id(5), status: 'done' }).success).toBe(
      true,
    );
    expect(UpdateProgressInputSchema.safeParse({ cell_id: id(5), progress_pct: 60 }).success).toBe(
      true,
    );
  });
});
