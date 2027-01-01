import { Platform } from 'react-native';
import AbrovaPush from '@abrova/push-react-native';

let initialized = false;
let initPromise: Promise<void> | null = null;

export async function initAbrovaPush(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;
  const apiKey = process.env.EXPO_PUBLIC_ABROVA_KEY;
  if (!apiKey) {
    console.warn('[abrova] EXPO_PUBLIC_ABROVA_KEY missing');
    return;
  }
  initPromise = (async () => {
    try {
      await AbrovaPush.init({
        apiKey,
        askNotificationPermission: false,
        showNotificationInForeground: true,
      });
      initialized = true;
    } catch (err) {
      console.warn('[abrova] init failed', err);
    } finally {
      initPromise = null;
    }
  })();
  return initPromise;
}

export async function registerAbrovaUser(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await initAbrovaPush();
    await AbrovaPush.setUserId(String(userId));
    await AbrovaPush.register({ userId: String(userId) });
  } catch (err) {
    console.warn('[abrova] register failed', err);
  }
}

export async function clearAbrovaUser(): Promise<void> {
  try {
    await initAbrovaPush();
    await AbrovaPush.clearUserId();
  } catch (err) {
    console.warn('[abrova] clearUserId failed', err);
  }
}

export async function requestAbrovaPermission(): Promise<boolean> {
  try {
    await initAbrovaPush();
    await AbrovaPush.requestNotificationPermission();
    return true;
  } catch {
    return false;
  }
}

export async function getInitialAbrovaMessage() {
  try {
    await initAbrovaPush();
    return await AbrovaPush.getInitialMessage();
  } catch {
    return null;
  }
}

export function onAbrovaNotificationTapped(cb: (msg: any) => void): () => void {
  try {
    return AbrovaPush.onNotificationTapped(cb);
  } catch {
    return () => {};
  }
}

export function onAbrovaMessage(cb: (msg: any) => void): () => void {
  try {
    return AbrovaPush.onMessage(cb);
  } catch {
    return () => {};
  }
}

export { AbrovaPush };
