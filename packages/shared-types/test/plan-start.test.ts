import { describe, expect, it } from 'vitest';
import {
  GenerateBoardDraftResultSchema,
  GoalNodeSchema,
  MakePlanInputSchema,
  PlanDraftAnswerSchema,
  PlanDraftSchema,
  PlanStartEditSchema,
  StartPlanInputSchema,
  UpdateItemFieldsSchema,
} from '../src/index.js';

const areas = [{ title: '몸', items: [{ id: '0-0', title: '걷기' }] }];

describe('plan draft', () => {
  it('needs names only and fills in the rest', () => {
    expect(PlanDraftSchema.parse({ areas })).toEqual({
      wish: '',
      end_day: null,
      starters: [],
      areas: [
        {
          title: '몸',
          items: [
            {
              id: '0-0',
              title: '걷기',
              repeat: null,
              time_of_day: 'any',
              due_date: null,
              ask: false,
            },
          ],
        },
      ],
    });
  });

  it('refuses repeated ids and starters that are not in the plan', () => {
    const twice = [{ title: '몸', items: [areas[0]!.items[0], areas[0]!.items[0]] }];
    expect(PlanDraftSchema.safeParse({ areas: twice }).success).toBe(false);
    expect(PlanDraftSchema.safeParse({ areas, starters: ['x'] }).success).toBe(false);
    expect(PlanDraftSchema.safeParse({ areas, starters: ['0-0', '0-0'] }).success).toBe(false);
    expect(PlanDraftSchema.safeParse({ areas, starters: ['0-0'] }).success).toBe(true);
  });

  it('tells a plan from "unclear"', () => {
    expect(PlanDraftAnswerSchema.parse({ unclear: true })).toEqual({ unclear: true });
    expect(PlanDraftAnswerSchema.parse({ draft: { areas } }).unclear).toBe(false);
    expect(PlanDraftAnswerSchema.safeParse({}).success).toBe(false);
  });

  it('leaves out what an edit does not name', () => {
    expect(PlanStartEditSchema.parse({ picks: ['0-0'] })).toEqual({ picks: ['0-0'] });
  });
});

describe('inputs', () => {
  it('make-plan takes 4 to 200 characters', () => {
    const input = { line: ' 살 빼기 ', year: 2027, start_day: '2027-01-01' };
    expect(MakePlanInputSchema.parse(input).line).toBe('살 빼기');
    expect(MakePlanInputSchema.safeParse({ ...input, line: '운동' }).success).toBe(false);
    expect(MakePlanInputSchema.safeParse({ ...input, line: '가'.repeat(201) }).success).toBe(false);
  });

  it('start_plan needs a pick and an end after the start', () => {
    const item = {
      title: '걷기',
      repeat: null,
      time_of_day: 'any',
      due_date: null,
      doing: true,
    };
    const plan = {
      title: '2027년',
      wish: '',
      line: null,
      view_type: 'mandalart',
      start_day: '2027-01-01',
      end_day: '2027-12-31',
      areas: [{ title: '몸', items: [item] }],
    };
    expect(StartPlanInputSchema.safeParse(plan).success).toBe(true);
    expect(StartPlanInputSchema.safeParse({ ...plan, end_day: '2026-12-31' }).success).toBe(false);
    const none = [{ title: '몸', items: [{ ...item, doing: false }] }];
    expect(StartPlanInputSchema.safeParse({ ...plan, areas: none }).success).toBe(false);
  });

  it('update_item knows two stages', () => {
    expect(UpdateItemFieldsSchema.safeParse({ stage: 'later', from: '2027-01-01' }).success).toBe(
      true,
    );
    expect(UpdateItemFieldsSchema.safeParse({ stage: 'done' }).success).toBe(false);
  });
});

describe('older data', () => {
  it('goals without the new columns and the old AI answer still parse', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const at = '2027-01-01T00:00:00+00:00';
    const goal = {
      id,
      user_id: id,
      board_id: id,
      parent_goal_id: null,
      level: 'core',
      title: '핵심',
      memo: null,
      status: 'todo',
      progress_pct: 0,
      target_date: null,
      period: null,
      color: null,
      position_index: 4,
      created_at: at,
      updated_at: at,
      updated_by: 'user',
    };
    expect(GoalNodeSchema.parse(goal)).toEqual(goal);
    const old = { draft: { core_goal: '핵심', sub_goals: [{ title: '몸', actions: ['걷기'] }] } };
    expect(GenerateBoardDraftResultSchema.parse(old)).toEqual(old);
  });
});
