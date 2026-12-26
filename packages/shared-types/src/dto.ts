import { z } from 'zod';
import { GOAL_CHILD_SLOT_COUNT, MANDALART_CENTER_POSITION } from './constants.js';
import { FocusTimeframeSchema, GoalLevelSchema, GoalStatusSchema } from './enums.js';
import {
  DateOnlySchema,
  HexColorSchema,
  IdSchema,
  IsoWeekdaySchema,
  MemoSchema,
  PositionIndexSchema,
  ProgressPctSchema,
  TimesPerWeekSchema,
  TimestampSchema,
  TitleSchema,
} from './tables.js';

// Inputs of the seven Phase 1 MCP tools (PRD 5.1). Tool names and top-level
// inputs are fixed; the same schemas validate app and web writes.

export const ListBoardsInputSchema = z.object({
  include_archived: z.boolean().optional(),
});
export type ListBoardsInput = z.infer<typeof ListBoardsInputSchema>;

export const GetBoardInputSchema = z.object({
  board_id: IdSchema,
  sub_goal_id: IdSchema.optional(),
});
export type GetBoardInput = z.infer<typeof GetBoardInputSchema>;

/** One sub goal of a board draft, optionally with its action titles. */
export const SubGoalDraftSchema = z.object({
  title: TitleSchema,
  actions: z.array(TitleSchema).max(GOAL_CHILD_SLOT_COUNT).optional(),
});
export type SubGoalDraft = z.infer<typeof SubGoalDraftSchema>;

export const CreateBoardInputSchema = z.object({
  title: TitleSchema,
  year: z.number().int().min(2000).max(2100),
  core_goal: TitleSchema,
  sub_goals: z.array(SubGoalDraftSchema).max(GOAL_CHILD_SLOT_COUNT).optional(),
});
export type CreateBoardInput = z.infer<typeof CreateBoardInputSchema>;

/** Board draft produced by the in-app AI (PRD 5.3). Same shape as `create_board`. */
export const BoardDraftSchema = CreateBoardInputSchema.pick({ core_goal: true, sub_goals: true });
export type BoardDraft = z.infer<typeof BoardDraftSchema>;

/** Editable fields of a goal as seen through a mandalart cell. */
export const CellFieldsSchema = z
  .object({
    title: TitleSchema,
    memo: MemoSchema.nullable(),
    target_date: DateOnlySchema.nullable(),
    color: HexColorSchema.nullable(),
  })
  .partial();
export type CellFields = z.infer<typeof CellFieldsSchema>;

const UpsertCellByIdSchema = z.object({
  board_id: IdSchema,
  cell_id: IdSchema,
  fields: CellFieldsSchema,
});

const UpsertCellByPositionSchema = z
  .object({
    board_id: IdSchema,
    level: GoalLevelSchema,
    /** Parent cell id; omitted for the core goal. */
    parent_id: IdSchema.optional(),
    position_index: PositionIndexSchema,
    fields: CellFieldsSchema,
  })
  .superRefine((value, ctx) => {
    const isCenter = value.position_index === MANDALART_CENTER_POSITION;
    if (value.level === 'core') {
      if (!isCenter) {
        ctx.addIssue({
          code: 'custom',
          path: ['position_index'],
          message: `core goal sits at position ${MANDALART_CENTER_POSITION}`,
        });
      }
      if (value.parent_id !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['parent_id'], message: 'core goal has no parent' });
      }
      return;
    }
    if (isCenter) {
      ctx.addIssue({
        code: 'custom',
        path: ['position_index'],
        message: `position ${MANDALART_CENTER_POSITION} is reserved for the parent goal`,
      });
    }
    if (value.parent_id === undefined) {
      ctx.addIssue({ code: 'custom', path: ['parent_id'], message: 'parent_id is required' });
    }
  });

/** Address a cell either by id or by (level, parent, position). */
export const UpsertCellInputSchema = z.union([UpsertCellByIdSchema, UpsertCellByPositionSchema]);
export type UpsertCellInput = z.infer<typeof UpsertCellInputSchema>;

export const UpdateProgressInputSchema = z
  .object({
    cell_id: IdSchema,
    progress_pct: ProgressPctSchema.optional(),
    status: GoalStatusSchema.optional(),
    note: z.string().max(2000).optional(),
  })
  .refine((value) => value.progress_pct !== undefined || value.status !== undefined, {
    message: 'progress_pct or status is required',
  });
export type UpdateProgressInput = z.infer<typeof UpdateProgressInputSchema>;

export const GetStaleOrFocusGoalsInputSchema = z.object({
  board_id: IdSchema,
  timeframe: FocusTimeframeSchema,
  limit: z.number().int().min(1).max(20).default(2),
});
export type GetStaleOrFocusGoalsInput = z.infer<typeof GetStaleOrFocusGoalsInputSchema>;

export const CreateContextualReminderInputSchema = z.object({
  board_id: IdSchema,
  cell_id: IdSchema,
  message: z.string().trim().min(1).max(1000),
  reason_context: z.string().trim().min(1).max(2000),
  scheduled_for: TimestampSchema,
});
export type CreateContextualReminderInput = z.infer<typeof CreateContextualReminderInputSchema>;

// ---------------------------------------------------------------------------
// In-app AI board draft (issue #8, PRD 5.3)
// ---------------------------------------------------------------------------

/** The shortest text a plan can start from: "살 빼기" says enough. */
export const PLAN_TEXT_MIN_LENGTH = 4;

/** What the user typed on S-02, plus the year the plan is for. */
export const GenerateBoardDraftInputSchema = z.object({
  prompt: z.string().trim().min(PLAN_TEXT_MIN_LENGTH).max(200),
  year: z.number().int().min(2000).max(2100),
});
export type GenerateBoardDraftInput = z.infer<typeof GenerateBoardDraftInputSchema>;

/** Why a board was started empty instead of with an AI draft. */
export const DraftFallbackReasonSchema = z.enum([
  'not_configured',
  'rate_limited',
  'timeout',
  'provider_error',
  'invalid_output',
]);
export type DraftFallbackReason = z.infer<typeof DraftFallbackReasonSchema>;

/**
 * Result of the `generate-board-draft` function. It only drafts; the app
 * then creates the board with `create_board`, with or without the draft, so
 * a failed draft never blocks starting a plan (REQ-03).
 */
export const GenerateBoardDraftResultSchema = z.union([
  z.object({ draft: BoardDraftSchema }),
  z.object({ draft: z.null(), reason: DraftFallbackReasonSchema }),
]);
export type GenerateBoardDraftResult = z.infer<typeof GenerateBoardDraftResultSchema>;

// ---------------------------------------------------------------------------
// Account deletion (issue #12, REQ-33)
// ---------------------------------------------------------------------------

/** The value the client must send so an account is never deleted by accident. */
export const DELETE_ACCOUNT_CONFIRMATION = 'delete-my-account';

export const DeleteAccountInputSchema = z.object({
  confirm: z.literal(DELETE_ACCOUNT_CONFIRMATION),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountInputSchema>;

/** Result of the `delete-account` function: rows removed, by table. */
export const DeleteAccountResultSchema = z.object({
  deleted: z.literal(true),
  counts: z.record(z.string(), z.number().int().nonnegative()),
});
export type DeleteAccountResult = z.infer<typeof DeleteAccountResultSchema>;

// ---------------------------------------------------------------------------
// Habits (issue #10, REQ-17)
// ---------------------------------------------------------------------------

/** A repeat rule as the user chooses it: daily, chosen weekdays, or N times a week. */
export const RepeatRuleInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('daily') }),
  z.object({
    kind: z.literal('weekdays'),
    /** ISO weekdays, 1 = Monday ... 7 = Sunday. */
    weekdays: z
      .array(IsoWeekdaySchema)
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length, { message: 'weekdays must be unique' }),
  }),
  z.object({ kind: z.literal('weekly_count'), times_per_week: TimesPerWeekSchema }),
]);
export type RepeatRuleInput = z.infer<typeof RepeatRuleInputSchema>;

/** Sets the rule from a local date on, or clears it (`rule: null`). */
export const SetGoalRepeatInputSchema = z.union([
  z.object({ goal_id: IdSchema, rule: RepeatRuleInputSchema, effective_from: DateOnlySchema }),
  z.object({ goal_id: IdSchema, rule: z.null() }),
]);
export type SetGoalRepeatInput = z.infer<typeof SetGoalRepeatInputSchema>;

/** Checks or unchecks one local date of a habit goal. */
export const SetHabitCheckInputSchema = z.object({
  goal_id: IdSchema,
  /** The user's local calendar date, never derived from a server clock. */
  date: DateOnlySchema,
  checked: z.boolean(),
});
export type SetHabitCheckInput = z.infer<typeof SetHabitCheckInputSchema>;
