import { z } from 'zod';
import { PROGRESS_MAX, PROGRESS_MIN } from './constants.js';
import {
  EntitlementSourceSchema,
  EntitlementStatusSchema,
  EntitlementTierSchema,
  ExportPresetSchema,
  ExportTypeSchema,
  GoalLevelSchema,
  GoalPeriodSchema,
  GoalRelationTypeSchema,
  GoalStatusSchema,
  ItemStageSchema,
  PlanningStyleSchema,
  PrintExportStatusSchema,
  ProfileRoleSchema,
  ProgressSourceSchema,
  ReminderCadenceSchema,
  ReminderStatusSchema,
  RepeatKindSchema,
  ReviewCadenceSchema,
  ThemeModeSchema,
  TimeOfDaySchema,
  UpdatedBySchema,
  ViewTypeSchema,
} from './enums.js';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** Row ids are UUIDs so rows can be created on a device before syncing (REQ-26). */
export const IdSchema = z.uuid();
export type Id = z.infer<typeof IdSchema>;

/** ISO 8601 timestamp with offset, as returned by PostgreSQL `timestamptz`. */
export const TimestampSchema = z.iso.datetime({ offset: true });

/** Calendar date `YYYY-MM-DD` (PostgreSQL `date`). */
export const DateOnlySchema = z.iso.date();

export const ProgressPctSchema = z.number().int().min(PROGRESS_MIN).max(PROGRESS_MAX);

/** View coordinate inside a 3x3 block (row-major, 0..8). */
export const PositionIndexSchema = z.number().int().min(0).max(8);

/** `#RRGGBB` color. */
export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const TitleSchema = z.string().trim().min(1).max(200);
export const MemoSchema = z.string().max(5000);

// ---------------------------------------------------------------------------
// Phase 1 — Goal Graph (canonical, view independent)
// ---------------------------------------------------------------------------

/** `goal_nodes` — the canonical goal. No view coordinates live here. */
export const GoalNodeSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  parent_goal_id: IdSchema.nullable(),
  level: GoalLevelSchema,
  title: TitleSchema,
  memo: MemoSchema.nullable(),
  status: GoalStatusSchema,
  progress_pct: ProgressPctSchema,
  target_date: DateOnlySchema.nullable(),
  period: GoalPeriodSchema.nullable(),
  color: HexColorSchema.nullable(),
  /** Ordering hint among siblings. Not a view coordinate. */
  position_index: z.number().int().min(0),
  /**
   * Action goals only. Null or missing: nobody has chosen on this plan, so
   * today's list keeps the rule it had. Optional, like `time_of_day`, so rows
   * read or cached before migration 20261226001100 still parse.
   */
  stage: ItemStageSchema.nullable().optional(),
  /**
   * Area goals only: true for one the person wrote by hand, whatever it is
   * called now. Null or missing: not known (made before 20261226001200).
   */
  by_hand: z.boolean().nullable().optional(),
  /** Missing means `any`. */
  time_of_day: TimeOfDaySchema.optional(),
  /** The database's own memory of a repeat that was turned off. Not for screens. */
  past_repeats: z.unknown().optional(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
  updated_by: UpdatedBySchema,
});
export type GoalNode = z.infer<typeof GoalNodeSchema>;

/** `goal_relations` — semantic links between goals. */
export const GoalRelationSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  source_goal_id: IdSchema,
  target_goal_id: IdSchema,
  relation_type: GoalRelationTypeSchema,
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type GoalRelation = z.infer<typeof GoalRelationSchema>;

/** View specific layout settings. Each view type validates its own shape. */
export const ViewConfigSchema = z.record(z.string(), z.unknown());
export type ViewConfig = z.infer<typeof ViewConfigSchema>;

/**
 * Mandalart layout: which 3x3 slot (0..8, never the center 4) a goal sits in
 * among its siblings. Goals without a placement fill the remaining slots in
 * sibling order.
 */
export const MandalartViewConfigSchema = z.object({
  placements: z.record(IdSchema, PositionIndexSchema).optional(),
});
export type MandalartViewConfig = z.infer<typeof MandalartViewConfigSchema>;

/** Task list: only the board order, which is the mandalart slot order. */
export const TaskListViewConfigSchema = MandalartViewConfigSchema;
export type TaskListViewConfig = z.infer<typeof TaskListViewConfigSchema>;

/** Mindmap: the board order plus the area (sub goal) whose actions are shown. */
export const MindmapViewConfigSchema = MandalartViewConfigSchema.extend({
  open_area_id: IdSchema.optional(),
});
export type MindmapViewConfig = z.infer<typeof MindmapViewConfigSchema>;

/** `board_views` — a rendering lens over the Goal Graph. Owns no goal data. */
export const BoardViewSchema = z.object({
  id: IdSchema,
  board_id: IdSchema,
  user_id: IdSchema,
  view_type: ViewTypeSchema,
  title: z.string().trim().min(1).max(100),
  is_default: z.boolean(),
  config: ViewConfigSchema,
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type BoardView = z.infer<typeof BoardViewSchema>;

// ---------------------------------------------------------------------------
// Phase 1 — containers, mandalart projection, logs
// ---------------------------------------------------------------------------

/** `boards` — plan container (year, archive). */
export const BoardSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  title: TitleSchema,
  year: z.number().int().min(2000).max(2100),
  /** The start day. Set only on plans made by `start_plan`. */
  period_start: DateOnlySchema.nullable(),
  period_end: DateOnlySchema.nullable(),
  theme_color: HexColorSchema.nullable(),
  is_archived: z.boolean(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type Board = z.infer<typeof BoardSchema>;

/**
 * `cells` — mandalart View #1 projection of the Goal Graph.
 * Values mirror `goal_nodes`; `goal_nodes` stays the source of truth.
 * Empty squares have no row.
 */
export const CellSchema = z.object({
  id: IdSchema,
  board_id: IdSchema,
  goal_node_id: IdSchema,
  level: GoalLevelSchema,
  parent_cell_id: IdSchema.nullable(),
  position_index: PositionIndexSchema,
  title: TitleSchema,
  memo: MemoSchema.nullable(),
  color: HexColorSchema.nullable(),
  status: GoalStatusSchema,
  progress_pct: ProgressPctSchema,
  target_date: DateOnlySchema.nullable(),
  updated_at: TimestampSchema,
  updated_by: UpdatedBySchema,
});
export type Cell = z.infer<typeof CellSchema>;

/**
 * `progress_logs` — history of direct progress changes, keyed by goal.
 * Append-only: rows are never edited, so there is no `updated_at`.
 */
export const ProgressLogSchema = z.object({
  id: IdSchema,
  cell_id: IdSchema.nullable(),
  goal_node_id: IdSchema,
  delta_note: z.string().max(2000).nullable(),
  previous_pct: ProgressPctSchema,
  new_pct: ProgressPctSchema,
  source: ProgressSourceSchema,
  /**
   * Set only for a habit check or uncheck: the local date it is about.
   * Defaults to null so rows read before the habits migration still parse.
   */
  habit_date: DateOnlySchema.nullable().default(null),
  /** Set with `habit_date`: true for a check, false for an uncheck. */
  habit_checked: z.boolean().nullable().default(null),
  /**
   * True when the change takes an earlier one back (the home's "되돌리기").
   * Undo rows are history, but not activity: they do not count as the goal
   * being touched and are not listed as a recent change.
   */
  is_undo: z.boolean().nullable().default(false),
  logged_at: TimestampSchema,
});
export type ProgressLog = z.infer<typeof ProgressLogSchema>;

// ---------------------------------------------------------------------------
// Habits (issue #10, REQ-17) — part of the Goal Graph, view independent
// ---------------------------------------------------------------------------

/** ISO weekday: 1 = Monday ... 7 = Sunday. Weeks run Monday to Sunday. */
export const IsoWeekdaySchema = z.number().int().min(1).max(7);
export type IsoWeekday = z.infer<typeof IsoWeekdaySchema>;

export const TimesPerWeekSchema = z.number().int().min(1).max(7);

/**
 * `goal_repeat_rules` — one version of a goal's repeat rule. A version applies
 * from `effective_from` (a local date) until the next version starts, so a
 * changed rule never rewrites the weeks before the change. A goal with at
 * least one row is a habit; its progress comes from `habit_checks`.
 */
export const GoalRepeatRuleSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  goal_node_id: IdSchema,
  effective_from: DateOnlySchema,
  kind: RepeatKindSchema,
  /** Sorted, unique; set only for `weekdays`. */
  weekdays: z.array(IsoWeekdaySchema).min(1).max(7).nullable(),
  /** Set only for `weekly_count`. */
  times_per_week: TimesPerWeekSchema.nullable(),
  /**
   * The last date before the person stopped the item; null while it runs.
   * Optional so rows read before migration 20261226001100 still parse.
   */
  last_date: DateOnlySchema.nullable().optional(),
  created_at: TimestampSchema,
});
export type GoalRepeatRule = z.infer<typeof GoalRepeatRuleSchema>;

/**
 * `habit_checks` — "done on this local date", at most one row per goal and
 * date. Unchecking deletes the row; `progress_logs` keeps the history.
 */
export const HabitCheckSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  goal_node_id: IdSchema,
  check_date: DateOnlySchema,
  source: ProgressSourceSchema,
  created_at: TimestampSchema,
});
export type HabitCheck = z.infer<typeof HabitCheckSchema>;

/** `reminders` — contextual reminders. */
export const ReminderSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  cell_id: IdSchema.nullable(),
  goal_node_id: IdSchema.nullable(),
  cadence: ReminderCadenceSchema,
  message: z.string().trim().min(1).max(1000),
  reason_context: z.string().max(2000).nullable(),
  scheduled_for: TimestampSchema,
  status: ReminderStatusSchema,
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type Reminder = z.infer<typeof ReminderSchema>;

/** `mcp_tokens` — only the hash is stored; the raw token is shown once. */
export const McpTokenSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  label: z.string().trim().min(1).max(100),
  token_hash: z.string().min(1),
  scopes: z.array(z.string().min(1)),
  last_used_at: TimestampSchema.nullable(),
  created_at: TimestampSchema,
});
export type McpToken = z.infer<typeof McpTokenSchema>;

/** `profiles` — onboarding answers (S-08) and theme mode. No sensitive data. */
export const ProfileSchema = z.object({
  user_id: IdSchema,
  role: ProfileRoleSchema,
  planning_style: PlanningStyleSchema,
  review_cadence: ReviewCadenceSchema,
  theme_mode: ThemeModeSchema,
  /**
   * Reminder choices (REQ-16), see `ReminderSettingsSchema`. Optional so that
   * profiles read before migration 20261226000600 still parse.
   */
  reminders_enabled: z.boolean().optional(),
  /** Quiet hours in minutes after local midnight; the end is not quiet. */
  reminder_quiet_start_min: z.number().int().min(0).max(1439).optional(),
  reminder_quiet_end_min: z.number().int().min(0).max(1439).optional(),
  reminder_daily_max: z.number().int().min(1).max(3).optional(),
  onboarded_at: TimestampSchema.nullable(),
  /** Written by `agree_to_terms` only. Missing before migration 20261226001000. */
  agreed_at: TimestampSchema.nullable().optional(),
  /** Only `TERMS_VERSION` counts (`isCurrentTerms`); an `agreed_at` alone does not. */
  agreed_version: z.string().nullable().optional(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Values saved when the user skips onboarding (screen-spec S-08). */
export const DEFAULT_PROFILE = {
  role: 'employee',
  planning_style: 'step_by_step',
  review_cadence: 'weekly',
  theme_mode: 'system',
} as const satisfies Pick<Profile, 'role' | 'planning_style' | 'review_cadence' | 'theme_mode'>;

// ---------------------------------------------------------------------------
// Phase 2 placeholders — schema only, features are not active in Phase 1
// ---------------------------------------------------------------------------

/** `print_exports` — print/export jobs. */
export const PrintExportSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  view_id: IdSchema.nullable(),
  export_type: ExportTypeSchema,
  preset: ExportPresetSchema,
  include_qr: z.boolean(),
  qr_target_url: z.url().nullable(),
  status: PrintExportStatusSchema,
  storage_path: z.string().nullable(),
  entitlement_id: IdSchema.nullable(),
  created_at: TimestampSchema,
  expires_at: TimestampSchema.nullable(),
});
export type PrintExport = z.infer<typeof PrintExportSchema>;

/** `entitlements` — lightweight access rights. Decided on the server only. */
export const EntitlementSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  tier: EntitlementTierSchema,
  feature_key: z.string().min(1).nullable(),
  feature_flags: z.record(z.string(), z.boolean()).nullable(),
  source: EntitlementSourceSchema,
  status: EntitlementStatusSchema,
  valid_from: TimestampSchema,
  valid_until: TimestampSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  created_at: TimestampSchema,
});
export type Entitlement = z.infer<typeof EntitlementSchema>;

/** `share_tokens` — read-only share links and QR targets (`/share/:token`). */
export const ShareTokenSchema = z.object({
  id: IdSchema,
  user_id: IdSchema,
  board_id: IdSchema,
  view_id: IdSchema.nullable(),
  token_hash: z.string().min(1),
  expires_at: TimestampSchema.nullable(),
  revoked_at: TimestampSchema.nullable(),
  created_at: TimestampSchema,
});
export type ShareToken = z.infer<typeof ShareTokenSchema>;
