import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '../network/api';
import { getDeviceId } from '../security/deviceKeys';

const seenPending = new Set<string>();

export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
}

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return null;
  const token = (await Notifications.getExpoPushTokenAsync()).data;
  return token;
}

export async function registerPushTokenWithBackend(pushToken: string): Promise<void> {
  const deviceId = await getDeviceId();
  await api.post('/devices/push-token', { deviceId, token: pushToken, platform: Platform.OS.toUpperCase() });
}

export function isDuplicatePending(pendingLoginId: string): boolean {
  if (seenPending.has(pendingLoginId)) return true;
  seenPending.add(pendingLoginId);
  return false;
}

export function clearPendingDedup(pendingLoginId: string): void {
  seenPending.delete(pendingLoginId);
}