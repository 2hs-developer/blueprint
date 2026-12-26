import { z } from 'zod';
import { DateOnlySchema, IdSchema, ProgressPctSchema, TimestampSchema } from './tables.js';

/** Raised when a widget built for an older shape could misread the summary. */
export const WIDGET_SNAPSHOT_VERSION = 1;

/** One of today's picks, as a widget needs it. */
export const WidgetFocusGoalSchema = z.object({
  goal_id: IdSchema,
  /** Addresses `update_progress`. Null: show the goal without a check button. */
  cell_id: IdSchema.nullable(),
  /** A habit is completed by checking today's date, a goal by going to 100%. */
  kind: z.enum(['habit', 'goal']),
  title: z.string(),
  area_title: z.string().nullable(),
  /** The goal's own colour, else its area's, else null (use the default). */
  color: z.string().nullable(),
  progress_pct: ProgressPctSchema,
  reason_text: z.string(),
  done: z.boolean(),
});
export type WidgetFocusGoal = z.infer<typeof WidgetFocusGoalSchema>;

export const WidgetAreaSchema = z.object({
  goal_id: IdSchema,
  title: z.string(),
  color: z.string().nullable(),
  progress_pct: ProgressPctSchema,
});
export type WidgetArea = z.infer<typeof WidgetAreaSchema>;

/**
 * The summary JSON the app writes to the phone's shared storage and every
 * native widget reads (PRD 3, REQ-15, W-01 to W-04).
 */
export const WidgetSnapshotSchema = z.object({
  version: z.literal(WIDGET_SNAPSHOT_VERSION),
  /** `signed_out` and `no_board` carry no user data at all. */
  state: z.enum([
    'signed_out',
    'no_board',
    'archived',
    'no_actions',
    'all_done',
    'first_steps',
    'active',
  ]),
  board: z.object({ id: IdSchema, title: z.string() }).nullable(),
  /** The local date the picks belong to. On another date they are out of date. */
  date: DateOnlySchema,
  overall_progress_pct: ProgressPctSchema,
  /** Today's picks in display order; a small widget shows the first ones. */
  today_focus_goals: z.array(WidgetFocusGoalSchema),
  done_count: z.number().int().min(0),
  /** Every area of the board, in board order. */
  areas: z.array(WidgetAreaSchema),
  recent_reminder: z
    .object({ id: IdSchema, goal_id: IdSchema.nullable(), message: z.string() })
    .nullable(),
  updated_at: TimestampSchema,
});
export type WidgetSnapshot = z.infer<typeof WidgetSnapshotSchema>;
