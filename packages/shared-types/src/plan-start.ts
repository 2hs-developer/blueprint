import { z } from 'zod';
import { GOAL_CHILD_SLOT_COUNT } from './constants.js';
import { PLAN_TEXT_MIN_LENGTH, RepeatRuleInputSchema } from './dto.js';
import { ItemStageSchema, PlanFormatSchema, TimeOfDaySchema } from './enums.js';
import { DateOnlySchema, IdSchema, TimestampSchema, TitleSchema } from './tables.js';

// Making and starting a plan (flow 1). Who calls what, and in which order:
// docs/design/flows/1-start-build.md.

/** The longest text the AI reads; longer text is moved over line by line. */
export const PLAN_TEXT_MAX_LENGTH = 200;
/** Items the AI chooses to start with. */
export const STARTER_COUNT = 3;
/** Items an AI plan or a list written by hand holds: eight areas of eight. */
export const PLAN_ITEM_MAX = GOAL_CHILD_SLOT_COUNT * GOAL_CHILD_SLOT_COUNT;
/**
 * Areas a plan holds: eight around the center, and eight of eight items written
 * by hand that sit below them (`addHandItems`). An AI plan has at most eight.
 */
export const PLAN_AREA_MAX = 2 * GOAL_CHILD_SLOT_COUNT;
/** Days a plan that was not started is kept, on the device and on the server. */
export const PLAN_START_KEEP_DAYS = 7;

/** Id of an item inside one draft. Not a goal id. */
export const PlanItemIdSchema = z.string().min(1).max(20);

/** One thing to do in a plan that has not started. */
export const PlanItemSchema = z.object({
  id: PlanItemIdSchema,
  title: TitleSchema,
  /** Null: done once. */
  repeat: RepeatRuleInputSchema.nullable().default(null),
  time_of_day: TimeOfDaySchema.default('any'),
  /**
   * The date the person or the AI wants. It may lie after the end of the plan:
   * show and save `dueWithin(due_date, end)`, so moving the end back restores it.
   */
  due_date: DateOnlySchema.nullable().default(null),
  /** The words do not say how often. Ask; never assume daily (D-50). */
  ask: z.boolean().default(false),
});
export type PlanItem = z.infer<typeof PlanItemSchema>;

export const PlanAreaSchema = z.object({
  title: TitleSchema,
  items: z.array(PlanItemSchema).max(GOAL_CHILD_SLOT_COUNT),
});
export type PlanArea = z.infer<typeof PlanAreaSchema>;

/** `plan_starts.draft`: everything that can be looked at and changed before starting. */
export const PlanDraftSchema = z
  .object({
    /** What the person wants in one sentence; empty when written by hand. */
    wish: z.string().trim().max(200).default(''),
    /** Only when the text names an end; else the app's own default. */
    end_day: DateOnlySchema.nullable().default(null),
    areas: z.array(PlanAreaSchema).min(1).max(PLAN_AREA_MAX),
    /** Ids of the items the AI chose to start with, already checked. */
    starters: z.array(PlanItemIdSchema).max(STARTER_COUNT).default([]),
    /** The text it was made from. Written by the database. */
    line: z.string().optional(),
  })
  .superRefine((draft, ctx) => {
    const ids = draft.areas.flatMap((area) => area.items.map((item) => item.id));
    const known = new Set(ids);
    if (known.size !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['areas'], message: 'item ids must be unique' });
    }
    if (new Set(draft.starters).size !== draft.starters.length) {
      ctx.addIssue({ code: 'custom', path: ['starters'], message: 'starters must be unique' });
    }
    if (draft.starters.some((id) => !known.has(id))) {
      ctx.addIssue({ code: 'custom', path: ['starters'], message: 'unknown item id' });
    }
  });
export type PlanDraft = z.infer<typeof PlanDraftSchema>;

/**
 * What the AI's answer comes to after parsing: a plan, or "I cannot tell what
 * you mean", which the screen turns into one question.
 */
export const PlanDraftAnswerSchema = z.union([
  z.object({ unclear: z.literal(true) }),
  z.object({
    unclear: z.literal(false).default(false),
    draft: PlanDraftSchema.refine((draft) => draft.areas.length <= GOAL_CHILD_SLOT_COUNT, {
      path: ['areas'],
      message: 'an AI plan has at most eight areas',
    }),
  }),
]);
export type PlanDraftAnswer = z.infer<typeof PlanDraftAnswerSchema>;

export const PlanMakingSchema = z.enum(['making', 'ready', 'unclear', 'failed', 'limited']);
export type PlanMaking = z.infer<typeof PlanMakingSchema>;

/** `plan_starts`: one row per person, gone once the plan starts. */
export const PlanStartSchema = z.object({
  user_id: IdSchema,
  line: z.string().max(PLAN_TEXT_MAX_LENGTH),
  year: z.number().int().min(2000).max(2100),
  /** Stays while a new one is being made. */
  draft: PlanDraftSchema.nullable(),
  picks: z.array(PlanItemIdSchema),
  /** Send this to `start_plan`. */
  change_id: IdSchema,
  making: PlanMakingSchema,
  make_id: IdSchema,
  making_since: TimestampSchema,
  /** Failures in a row; from the second on, offer writing by hand first. */
  fails: z.number().int().min(0),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type PlanStart = z.infer<typeof PlanStartSchema>;

/** The columns a person may write themselves, before starting. */
export const PlanStartEditSchema = z
  .object({
    draft: PlanDraftSchema,
    picks: z.array(PlanItemIdSchema).max(PLAN_AREA_MAX * GOAL_CHILD_SLOT_COUNT),
  })
  .partial();
export type PlanStartEdit = z.infer<typeof PlanStartEditSchema>;

/** Body of the `make-plan` function. */
export const MakePlanInputSchema = z.object({
  line: z.string().trim().min(PLAN_TEXT_MIN_LENGTH).max(PLAN_TEXT_MAX_LENGTH),
  /** The year the plan ends in, unless the text says otherwise. */
  year: z.number().int().min(2000).max(2100),
  /** The person's start day (`startChoice`): the starters must fit it. */
  start_day: DateOnlySchema,
});
export type MakePlanInput = z.infer<typeof MakePlanInputSchema>;

/**
 * Answer of `make-plan`. The plan itself is read from `plan_starts`, so a
 * screen that was closed and one that waited see the same thing.
 */
export const MakePlanResultSchema = z.object({
  result: z.enum([
    ...PlanMakingSchema.options,
    /** The words need a person, not a plan. Nothing is kept. */
    'care',
    'no_consent',
    'too_many_boards',
  ]),
});
export type MakePlanResult = z.infer<typeof MakePlanResultSchema>;

/** `p_plan` of `start_plan`. Build it with `startPlanInput` (packages/core). */
export const StartPlanInputSchema = z
  .object({
    title: TitleSchema,
    /** Empty: the center of the plan says the title. */
    wish: z.string().trim().max(200),
    /** The person's own words, kept as the memo of the core goal. */
    line: z.string().max(5000).nullable(),
    view_type: PlanFormatSchema,
    start_day: DateOnlySchema,
    end_day: DateOnlySchema,
    areas: z
      .array(
        z.object({
          title: TitleSchema,
          /** Written by the person, not by the AI. */
          by_hand: z.boolean().optional(),
          items: z
            .array(
              z.object({
                title: TitleSchema,
                repeat: RepeatRuleInputSchema.nullable(),
                time_of_day: TimeOfDaySchema,
                due_date: DateOnlySchema.nullable(),
                doing: z.boolean(),
              }),
            )
            .max(GOAL_CHILD_SLOT_COUNT),
        }),
      )
      .min(1)
      .max(PLAN_AREA_MAX),
  })
  .refine((plan) => plan.end_day >= plan.start_day, {
    path: ['end_day'],
    message: 'a plan ends on or after its start day',
  })
  .refine((plan) => plan.areas.some((area) => area.items.some((item) => item.doing)), {
    path: ['areas'],
    message: 'choose at least one item',
  });
export type StartPlanInput = z.infer<typeof StartPlanInputSchema>;

export const StartPlanResultSchema = z.object({
  board_id: IdSchema,
  /** True when this change id had already made the plan. */
  repeated: z.boolean(),
});
export type StartPlanResult = z.infer<typeof StartPlanResultSchema>;

/** `p_fields` of `update_item`: start, stop, or set the time of day. */
export const UpdateItemFieldsSchema = z
  .object({
    stage: ItemStageSchema,
    /**
     * With `stage`, required for a repeating item: the person's date on which
     * it starts, or from which it is no longer done.
     */
    from: DateOnlySchema,
    time_of_day: TimeOfDaySchema,
  })
  .partial();
export type UpdateItemFields = z.infer<typeof UpdateItemFieldsSchema>;
