import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { RappelPlanifie } from './rappels';

// The only file that talks to the phone's notification system. Reminders are
// local: scheduled on the phone itself, no server, no account.

const CHANNEL_ID = 'rappels-credits';

export interface NotificationPermission {
  status: 'granted' | 'denied' | 'undetermined';
  /** False once Android stops showing the question: only the phone's settings can allow them then. */
  canAskAgain: boolean;
}

/** Once, at start: reminders show even with the app open, on their own Android channel. */
export async function configureNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Rappels de crédits',
      description: "Avant la date d'échéance d'un crédit.",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
}

export async function readPermission(): Promise<NotificationPermission> {
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  return { status, canAskAgain };
}

export async function requestPermission(): Promise<NotificationPermission> {
  const { status, canAskAgain } = await Notifications.requestPermissionsAsync();
  return { status, canAskAgain };
}

let pending: Promise<void> = Promise.resolve();

/**
 * Replaces every scheduled reminder with these. Calls run one after the
 * other, so two quick changes can never interleave into duplicates.
 */
export function syncRappels(rappels: RappelPlanifie[]): Promise<void> {
  pending = pending
    .catch(() => undefined)
    .then(async () => {
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const rappel of rappels) {
        await Notifications.scheduleNotificationAsync({
          content: { title: rappel.titre, body: rappel.texte, data: { creditId: rappel.creditId } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: rappel.date, channelId: CHANNEL_ID },
        });
      }
    });
  return pending;
}

/**
 * Calls `open` with the credit of a reminder he taps, including the one that
 * started the app. Returns the unsubscribe function.
 */
export function onRappelOpened(open: (creditId: number) => void): () => void {
  let handled: string | null = null;
  const handle = (response: Notifications.NotificationResponse | null) => {
    if (!response) {
      return;
    }
    // The tap that started the app can arrive both ways: open it once.
    const key = `${response.notification.request.identifier}@${response.notification.date}`;
    const creditId = response.notification.request.content.data?.creditId;
    if (key === handled || typeof creditId !== 'number') {
      return;
    }
    handled = key;
    open(creditId);
  };
  handle(Notifications.getLastNotificationResponse());
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}
