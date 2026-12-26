import { COPY, type ReminderResponse } from '@blueprint/client';
import * as Notifications from 'expo-notifications';
import type { NotificationPermission, Notifier } from '../reminders/engine';
import { parsePayload, type ReminderPayload } from '../reminders/model';

const CHANNEL = 'reminders';
/** With "완료!", and without it for a reminder that names no goal. */
const CATEGORY = { goal: 'reminder', plain: 'reminder_plain' };
const ANSWERS: readonly ReminderResponse[] = ['accept', 'later', 'complete'];

// Also while the app is open: the reminder has its moment then too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let prepared: Promise<unknown> | null = null;

/** Android asks for permission only once there is a channel to show things in. */
function prepare() {
  prepared ??= (async () => {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: COPY.reminders.title,
      importance: Notifications.AndroidImportance.DEFAULT,
      // Follows the phone's own choice to hide what is private while locked.
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    const button = (identifier: ReminderResponse, buttonTitle: string) => ({
      identifier,
      buttonTitle,
      // Opening the app is the only way an answer surely arrives when it was closed.
      options: { opensAppToForeground: true },
    });
    const plain = [button('accept', COPY.reminders.accept), button('later', COPY.reminders.later)];
    const options = { previewPlaceholder: COPY.reminders.hidden };
    await Notifications.setNotificationCategoryAsync(CATEGORY.plain, plain, options);
    await Notifications.setNotificationCategoryAsync(
      CATEGORY.goal,
      [...plain, button('complete', COPY.reminders.complete)],
      options,
    );
  })().catch((error: unknown) => {
    prepared = null;
    throw error;
  });
  return prepared;
}

function toPermission({
  granted,
  canAskAgain,
  ios,
}: Notifications.NotificationPermissionsStatus): NotificationPermission {
  const { PROVISIONAL, EPHEMERAL } = Notifications.IosAuthorizationStatus;
  if (granted || ios?.status === PROVISIONAL || ios?.status === EPHEMERAL) return 'granted';
  return canAskAgain ? 'undetermined' : 'denied';
}

export const notifier: Notifier | null = {
  permission: async () => toPermission(await Notifications.getPermissionsAsync()),

  async requestPermission() {
    await prepare();
    const answer = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    return toPermission(answer) === 'granted' ? 'granted' : 'denied';
  },

  async scheduled() {
    const requests = await Notifications.getAllScheduledNotificationsAsync();
    return requests.map(({ identifier, content }) => ({
      id: identifier,
      at: Number(content.data?.fire_at ?? Infinity),
    }));
  },

  async schedule({ id, body, at, payload }) {
    await prepare();
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        body,
        sound: 'default',
        categoryIdentifier: payload.item.goal_id ? CATEGORY.goal : CATEGORY.plain,
        data: { ...payload, fire_at: at },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: CHANNEL,
      },
    });
  },

  cancel: (id) => Notifications.cancelScheduledNotificationAsync(id),
  dismiss: (id) => Notifications.dismissNotificationAsync(id),

  async removeAll() {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  },

  onResponse(listener: (payload: ReminderPayload, response: ReminderResponse | 'open') => void) {
    // The tap that started the app may come both ways.
    const seen = new Set<string>();
    const handle = ({ actionIdentifier, notification }: Notifications.NotificationResponse) => {
      const { identifier, content } = notification.request;
      const tap = `${identifier}|${actionIdentifier}|${notification.date}`;
      if (seen.has(tap)) return;
      seen.add(tap);
      // Otherwise the next start of the app would hear of it again.
      Notifications.clearLastNotificationResponse();
      const payload = parsePayload(content.data);
      const answer = ANSWERS.find((item) => item === actionIdentifier);
      if (payload) listener(payload, answer ?? 'open');
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(handle);
    const last = Notifications.getLastNotificationResponse();
    if (last) handle(last);
    return () => subscription.remove();
  },
};
