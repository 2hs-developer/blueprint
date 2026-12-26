import {
  REMINDER_HISTORY_DAYS,
  pickReminder,
  planReminders,
  type ReminderHistoryEntry,
  type ReminderInput,
  type ReminderPlanOptions,
  type ReminderSuggestion,
} from '@blueprint/core';
import {
  DEFAULT_REMINDER_SETTINGS,
  ReminderSchema,
  ReminderSettingsSchema,
  type Reminder,
  type ReminderSettings,
  type ReminderStatus,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import type { TodayClock } from '../today/model.js';
import type { QuickActions } from './actions.js';
import { loadBoardActivity, toReminderBoard, type ActivitySources } from './load.js';

/** "할게요" / "미룰게요" / "완료!" (REQ-16-3). */
export type ReminderResponse = 'accept' | 'later' | 'complete';

/** The most rows one list reads. At most 100 can be pending per account. */
export const REMINDER_LIST_LIMIT = 200;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SETTINGS_COLUMNS = Object.keys(ReminderSettingsSchema.shape).join(', ');

/** Shown reminders as the rule counts them. */
export function toReminderHistory(rows: readonly Reminder[]): ReminderHistoryEntry[] {
  return rows
    .filter((row) => row.status !== 'pending')
    .map((row) => ({
      goal_id: row.goal_node_id,
      shown_at: row.scheduled_for,
      dismissed: row.status === 'dismissed',
    }));
}

/**
 * Reminder data access (issue #5). Reads and writes only the signed-in
 * user's rows (RLS). `README.md` next to this file says what the mobile app
 * does with it.
 *
 * Reminders made by the rule are not stored when they are planned; only an
 * answer to one is. `scheduled_for` of a row that is no longer pending is
 * when it was shown.
 */
export function createRemindersApi(
  client: SupabaseClient,
  sources: ActivitySources,
  actions: Pick<QuickActions, 'complete' | 'start'>,
) {
  async function currentUserId(): Promise<string> {
    const { data } = await client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new AppError('session_expired');
    return id;
  }

  async function getSettings(): Promise<ReminderSettings> {
    const { data, error } = await client
      .from('profiles')
      .select(SETTINGS_COLUMNS)
      .eq('user_id', await currentUserId())
      .maybeSingle();
    if (error) throw toAppError(error);
    return data ? ReminderSettingsSchema.parse(data) : DEFAULT_REMINDER_SETTINGS;
  }

  async function listReminders(
    filter: { statuses?: readonly ReminderStatus[]; since?: string } = {},
  ): Promise<Reminder[]> {
    let query = client.from('reminders').select('*');
    if (filter.statuses) query = query.in('status', filter.statuses);
    if (filter.since) query = query.gte('scheduled_for', filter.since);
    const { data, error } = await query
      .order('scheduled_for', { ascending: false })
      .limit(REMINDER_LIST_LIMIT);
    if (error) throw toAppError(error);
    return ReminderSchema.array().parse(data ?? []);
  }

  async function updateReminder(
    id: string,
    values: Partial<Pick<Reminder, 'status' | 'scheduled_for'>>,
  ): Promise<void> {
    const { data, error } = await client
      .from('reminders')
      .update(values)
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) throw toAppError(error);
    if (!data) throw new AppError('not_found');
  }

  /**
   * Everything the rule needs for these boards. `shownOnDevice` are the
   * notifications this phone has shown that were not answered; the server
   * does not know about those.
   */
  async function load(
    boardIds: readonly string[],
    clock: TodayClock,
    shownOnDevice: readonly ReminderHistoryEntry[],
  ): Promise<ReminderInput | null> {
    const settings = await getSettings();
    if (!settings.reminders_enabled) return null;
    const since = new Date(
      Date.parse(clock.now) - (REMINDER_HISTORY_DAYS + 1) * MS_PER_DAY,
    ).toISOString();
    const [pending, shown, ...loaded] = await Promise.all([
      listReminders({ statuses: ['pending'] }),
      listReminders({ statuses: ['sent', 'accepted', 'dismissed'], since }),
      ...boardIds.map((id) => loadBoardActivity(sources, id, clock)),
    ]);
    return {
      boards: loaded.flatMap((item) => (item ? [toReminderBoard(item)] : [])),
      pending,
      history: [...toReminderHistory(shown), ...shownOnDevice],
      settings,
      clock,
    };
  }

  return {
    /** The defaults (off) until the user has chosen. */
    getSettings,

    /** Turns reminders on or off (`reminders_enabled`) or changes the other choices. */
    async updateSettings(changes: Partial<ReminderSettings>): Promise<ReminderSettings> {
      const parsed = ReminderSettingsSchema.partial().safeParse(changes);
      if (!parsed.success || Object.keys(parsed.data).length === 0) {
        throw new AppError('invalid_input');
      }
      const userId = await currentUserId();
      // Not an upsert: users may update only some columns of their profile.
      const updated = await client
        .from('profiles')
        .update(parsed.data)
        .eq('user_id', userId)
        .select(SETTINGS_COLUMNS)
        .maybeSingle();
      if (updated.error) throw toAppError(updated.error);
      if (updated.data) return ReminderSettingsSchema.parse(updated.data);
      const inserted = await client
        .from('profiles')
        .insert({ user_id: userId, ...parsed.data })
        .select(SETTINGS_COLUMNS)
        .single();
      if (inserted.error) throw toAppError(inserted.error);
      return ReminderSettingsSchema.parse(inserted.data);
    },

    /** Stored reminders, latest first. */
    listReminders,

    /** Puts a stored reminder away without touching its goal. */
    dismiss(id: string): Promise<void> {
      return updateReminder(id, { status: 'dismissed' });
    },

    /** Records that a stored reminder was shown, so it is not shown again. */
    markShown(id: string, shownAt: string): Promise<void> {
      return updateReminder(id, { status: 'sent', scheduled_for: shownAt });
    },

    /** The reminder worth showing right now, or null. */
    async getCurrent(
      boardIds: readonly string[],
      clock: TodayClock,
      shownOnDevice: readonly ReminderHistoryEntry[] = [],
    ): Promise<ReminderSuggestion | null> {
      const input = await load(boardIds, clock, shownOnDevice);
      return input && pickReminder(input);
    },

    /** The notifications to schedule on this phone; empty while reminders are off. */
    async getPlan(
      boardIds: readonly string[],
      clock: TodayClock,
      shownOnDevice: readonly ReminderHistoryEntry[] = [],
      options?: ReminderPlanOptions,
    ): Promise<ReminderSuggestion[]> {
      const input = await load(boardIds, clock, shownOnDevice);
      return input ? planReminders(input, options) : [];
    },

    /**
     * The user's one-tap answer. The goal is written first and the answer
     * second, so an attempt that failed halfway can simply be repeated.
     */
    async respond(
      reminder: Pick<
        ReminderSuggestion,
        'reminder_id' | 'board_id' | 'goal_id' | 'message' | 'reason' | 'show_at'
      >,
      response: ReminderResponse,
      clock: Pick<TodayClock, 'today'>,
    ): Promise<void> {
      if (response === 'complete') {
        if (reminder.goal_id === null) throw new AppError('invalid_input');
        await actions.complete(reminder.goal_id, clock);
      } else if (response === 'accept' && reminder.goal_id !== null) {
        await actions.start(reminder.goal_id);
      }
      const status: ReminderStatus = response === 'later' ? 'dismissed' : 'accepted';
      if (reminder.reminder_id !== null) {
        await updateReminder(reminder.reminder_id, { status, scheduled_for: reminder.show_at });
        return;
      }
      const { error } = await client.from('reminders').insert({
        user_id: await currentUserId(),
        board_id: reminder.board_id,
        goal_node_id: reminder.goal_id,
        message: reminder.message,
        reason_context: reminder.reason,
        scheduled_for: reminder.show_at,
        status,
      });
      if (!error) return;
      const failure = toAppError(error);
      // The table is full (1000 rows). The goal is already saved, and the
      // phone still knows it showed this one, so the tap must not fail.
      if (failure.code !== 'too_many_reminders') throw failure;
    },
  };
}

export type RemindersApi = ReturnType<typeof createRemindersApi>;
