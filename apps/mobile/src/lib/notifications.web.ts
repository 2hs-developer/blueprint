import type { Notifier } from '../reminders/engine';

/** A browser has no notifications that ring while the app is closed. */
export const notifier: Notifier | null = null;
