import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../auth/AuthContext';
import { registerForPushNotificationsAsync, registerPushTokenWithBackend, configureNotifications } from './pushNotifications';
import {
  subscribeToPendingLoginRequests,
  resetPendingLoginDeduper,
  startPendingLoginBridge,
  type PendingLoginRequest,
} from './notificationBridge';
import PendingLoginApproval, { type PendingLoginApprovalResult } from '../../features/auth/PendingLoginApproval';

export default function PushBootstrap() {
  const router = useRouter();
  const { status } = useAuth();
  const [queue, setQueue] = useState<PendingLoginRequest[]>([]);

  // Native push registration only. Web uses the polling transport below.
  useEffect(() => {
    if (status !== 'authenticated' || Platform.OS === 'web') return;
    let cancelled = false;
    configureNotifications();
    (async () => {
      try {
        const token = await registerForPushNotificationsAsync();
        if (token && !cancelled) await registerPushTokenWithBackend(token);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [status]);

  // Shared pending-login transport: push on native, polling (+ realtime hint) on web.
  useEffect(() => {
    if (status !== 'authenticated') return undefined;
    startPendingLoginBridge();
    const unsubscribe = subscribeToPendingLoginRequests((request) => {
      if (Platform.OS === 'web') {
        setQueue((previous) => (
          previous.some((item) => item.pendingLoginId === request.pendingLoginId)
            ? previous
            : [...previous, request]
        ));
        return;
      }
      router.push({ pathname: '/passwordless-login', params: { pendingLoginId: request.pendingLoginId } } as any);
    });
    return () => unsubscribe();
  }, [status, router]);

  const activeRequest = queue.length > 0 ? queue[0] : null;

  const resolveActive = useCallback((pendingLoginId: string, _result: PendingLoginApprovalResult) => {
    resetPendingLoginDeduper(pendingLoginId);
    setQueue((previous) => previous.filter((item) => item.pendingLoginId !== pendingLoginId));
  }, []);

  const dismissActive = useCallback((pendingLoginId: string) => {
    // Keep the dedup mark so a dismissed request is not shown again immediately.
    setQueue((previous) => previous.filter((item) => item.pendingLoginId !== pendingLoginId));
  }, []);

  if (Platform.OS !== 'web' || !activeRequest) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => dismissActive(activeRequest.pendingLoginId)}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <PendingLoginApproval
            key={activeRequest.pendingLoginId}
            pendingLoginId={activeRequest.pendingLoginId}
            deviceName={activeRequest.deviceName}
            deviceType={activeRequest.deviceType}
            platform={activeRequest.platform}
            ipAddress={activeRequest.ipAddress}
            userAgent={activeRequest.userAgent}
            createdAt={activeRequest.createdAt}
            expiresAt={activeRequest.expiresAt}
            allowDismiss
            onDismiss={() => dismissActive(activeRequest.pendingLoginId)}
            onResolved={(result) => resolveActive(activeRequest.pendingLoginId, result)}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2,8,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: { width: '100%', maxWidth: 460 },
});
