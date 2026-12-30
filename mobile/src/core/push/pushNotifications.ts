import { Platform } from 'react-native';
import { api } from '../network/api';
import { getDeviceId } from '../security/deviceKeys';

type NotificationsModule = typeof import('expo-notifications');

const seenPending = new Set<string>();

function isWeb(): boolean {
  return Platform.OS === 'web';
}

/**
 * expo-notifications is native-only. It is loaded lazily inside native
 * branches so importing this file on web never executes native module code.
 */
function getNotifications(): NotificationsModule | null {
  if (isWeb()) return null;
  try {
    // eslint-disable-next-line global-require
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

export function configureNotifications(): boolean {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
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
      void Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.HIGH,
      }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  const Notifications = getNotifications();
  if (!Notifications) return null;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;
    const token = (await Notifications.getExpoPushTokenAsync({
      projectId: '123c5a49-fc1e-4736-84b6-fd299d3ad1a7',
    })).data;
    return token || null;
  } catch {
    return null;
  }
}

export async function registerPushTokenWithBackend(pushToken: string): Promise<void> {
  if (isWeb()) return;
  const deviceId = await getDeviceId();
  await api.post('/devices/push-token', { deviceId, token: pushToken, platform: Platform.OS.toUpperCase() });
}

export type NotificationPermissionState = 'granted' | 'denied' | 'unavailable';

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  const Notifications = getNotifications();
  if (!Notifications) return 'unavailable';
  try {
    const result = await Notifications.getPermissionsAsync();
    return result.status === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function scheduleLocalNotification(title: string, body: string): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribePushPendingLoginIds(
  callback: (pendingLoginId: string, data: Record<string, any>) => void,
): () => void {
  const Notifications = getNotifications();
  if (!Notifications) return () => {};
  try {
    const sub = Notifications.addNotificationResponseReceivedListener((response: any) => {
      const data = response?.notification?.request?.content?.data ?? {};
      const pendingLoginId = data?.pendingLoginId || data?.pending_login_id;
      if (pendingLoginId) callback(String(pendingLoginId), data);
    });
    return () => {
      try { sub.remove(); } catch { /* ignore */ }
    };
  } catch {
    return () => {};
  }
}

export async function getInitialPendingLoginIdFromPush(): Promise<string | null> {
  const Notifications = getNotifications();
  if (!Notifications) return null;
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    const data = response?.notification?.request?.content?.data as any;
    const pendingLoginId = data?.pendingLoginId || data?.pending_login_id;
    return pendingLoginId ? String(pendingLoginId) : null;
  } catch {
    return null;
  }
}

export function isDuplicatePending(pendingLoginId: string): boolean {
  if (seenPending.has(pendingLoginId)) return true;
  seenPending.add(pendingLoginId);
  return false;
}

export function clearPendingDedup(pendingLoginId?: string): void {
  if (pendingLoginId) seenPending.delete(pendingLoginId);
  else seenPending.clear();
}
