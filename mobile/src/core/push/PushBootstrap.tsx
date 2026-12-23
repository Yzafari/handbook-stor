import React, { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { getDeviceId } from '../security/deviceKeys';
import { registerForPushNotificationsAsync, registerPushTokenWithBackend, isDuplicatePending } from './pushNotifications';
import { clearRefreshToken } from '../security/secureTokens';

export default function PushBootstrap() {
  const router = useRouter();
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    (async () => {
      try {
        const token = await registerForPushNotificationsAsync();
        if (token && !cancelled) await registerPushTokenWithBackend(token);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [status]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as any;
      const pendingLoginId = data?.pendingLoginId || data?.pending_login_id;
      if (!pendingLoginId) return;
      if (isDuplicatePending(String(pendingLoginId))) return;
      router.push({ pathname: '/passwordless-login', params: { pendingLoginId: String(pendingLoginId) } } as any);
    });
    // cold start
    Notifications.getLastNotificationResponseAsync().then((resp) => {
      if (!resp) return;
      const data = resp.notification.request.content.data as any;
      const pendingLoginId = data?.pendingLoginId || data?.pending_login_id;
      if (pendingLoginId) router.push({ pathname: '/passwordless-login', params: { pendingLoginId: String(pendingLoginId) } } as any);
    });
    return () => sub.remove();
  }, [router]);

  return null;
}