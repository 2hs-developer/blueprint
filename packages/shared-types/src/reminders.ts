import type { z } from 'zod';
import { ProfileSchema } from './tables.js';

/** The user's reminder choices (REQ-16), stored on their `profiles` row. */
export const ReminderSettingsSchema = ProfileSchema.pick({
  reminders_enabled: true,
  reminder_quiet_start_min: true,
  reminder_quiet_end_min: true,
  reminder_daily_max: true,
}).required();
export type ReminderSettings = z.infer<typeof ReminderSettingsSchema>;

/**
 * Off until the user turns reminders on (REQ-16-1). Quiet from 21:00 to
 * 08:00, one reminder a day. The same defaults are in migration
 * 20261226000600; keep both in step.
 */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  reminders_enabled: false,
  reminder_quiet_start_min: 21 * 60,
  reminder_quiet_end_min: 8 * 60,
  reminder_daily_max: 1,
};
