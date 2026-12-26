import { z } from 'zod';

export const GoalLevelSchema = z.enum(['core', 'sub', 'action']);
export type GoalLevel = z.infer<typeof GoalLevelSchema>;

export const GoalStatusSchema = z.enum(['todo', 'in_progress', 'done']);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const GoalPeriodSchema = z.enum(['year', 'half', 'quarter', 'month', 'week', 'day']);
export type GoalPeriod = z.infer<typeof GoalPeriodSchema>;

export const UpdatedBySchema = z.enum(['user', 'ai_mcp']);
export type UpdatedBy = z.infer<typeof UpdatedBySchema>;

export const GoalRelationTypeSchema = z.enum([
  'parent_child',
  'depends_on',
  'aligns_with',
  'blocks',
  'related_to',
]);
export type GoalRelationType = z.infer<typeof GoalRelationTypeSchema>;

export const ViewTypeSchema = z.enum([
  'mandalart',
  'quarterly_roadmap',
  'monthly_roadmap',
  'okr',
  'eisenhower',
  'routine_table',
  'mindmap',
  'task_list',
]);
export type ViewType = z.infer<typeof ViewTypeSchema>;

/**
 * The views a user can choose today, in the order they are offered (D-48).
 * The database accepts the same three in `set_default_view`.
 */
export const PlanFormatSchema = ViewTypeSchema.extract(['mandalart', 'task_list', 'mindmap']);
export type PlanFormat = z.infer<typeof PlanFormatSchema>;

export const ProgressSourceSchema = z.enum(['app', 'web', 'widget', 'mcp']);
export type ProgressSource = z.infer<typeof ProgressSourceSchema>;

/**
 * How a habit goal repeats (issue #10, REQ-17): every day, on chosen
 * weekdays, or a number of times per week on any days.
 */
export const RepeatKindSchema = z.enum(['daily', 'weekdays', 'weekly_count']);
export type RepeatKind = z.infer<typeof RepeatKindSchema>;

/**
 * An action goal the person is doing, or one that waits in the plan (D-52).
 * "Done" is not a stage: it is the goal's `status`, and it wins (`itemState`).
 */
export const ItemStageSchema = z.enum(['doing', 'later']);
export type ItemStage = z.infer<typeof ItemStageSchema>;

export const TimeOfDaySchema = z.enum(['morning', 'evening', 'any']);
export type TimeOfDay = z.infer<typeof TimeOfDaySchema>;

export const ReminderCadenceSchema = z.enum(['weekly', 'monthly', 'contextual']);
export type ReminderCadence = z.infer<typeof ReminderCadenceSchema>;

export const ReminderStatusSchema = z.enum(['pending', 'sent', 'accepted', 'dismissed']);
export type ReminderStatus = z.infer<typeof ReminderStatusSchema>;

export const ProfileRoleSchema = z.enum(['employee', 'student', 'freelancer', 'founder', 'other']);
export type ProfileRole = z.infer<typeof ProfileRoleSchema>;

export const PlanningStyleSchema = z.enum(['big_picture', 'step_by_step', 'daily_routine']);
export type PlanningStyle = z.infer<typeof PlanningStyleSchema>;

export const ReviewCadenceSchema = z.enum(['daily', 'weekly', 'monthly']);
export type ReviewCadence = z.infer<typeof ReviewCadenceSchema>;

export const ThemeModeSchema = z.enum(['system', 'light', 'dark']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const FocusTimeframeSchema = z.enum(['week', 'month']);
export type FocusTimeframe = z.infer<typeof FocusTimeframeSchema>;

// Phase 2 placeholders (PRD 4.2). Defined now so the schema stays in one place.
export const ExportTypeSchema = z.enum(['pdf', 'png']);
export type ExportType = z.infer<typeof ExportTypeSchema>;

export const ExportPresetSchema = z.enum([
  'a4',
  'a3',
  'poster',
  'diary_insert',
  'wallpaper_phone',
  'wallpaper_tablet',
  'retrospective_poster',
]);
export type ExportPreset = z.infer<typeof ExportPresetSchema>;

export const PrintExportStatusSchema = z.enum(['queued', 'ready', 'failed', 'expired']);
export type PrintExportStatus = z.infer<typeof PrintExportStatusSchema>;

export const EntitlementTierSchema = z.enum(['free', 'plus', 'pro']);
export type EntitlementTier = z.infer<typeof EntitlementTierSchema>;

export const EntitlementSourceSchema = z.enum(['subscription', 'one_time', 'promo', 'trial']);
export type EntitlementSource = z.infer<typeof EntitlementSourceSchema>;

export const EntitlementStatusSchema = z.enum(['active', 'expired', 'revoked']);
export type EntitlementStatus = z.infer<typeof EntitlementStatusSchema>;
