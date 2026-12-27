import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter, type Href } from 'expo-router';

import { useAuth } from '../../core/auth/AuthContext';
import { setSubscriptionExpiredHandler } from '../../core/network/api';
import { clearPdfCache } from '../../core/offline/pdfCache';
import { setCacheDownloadsBlocked } from '../../core/offline/cacheDownloadGate';
import { fetchSubscriptionStatus } from './subscription.service';
import {
  clockOffsetFromStatus,
  effectiveSubscriptionStatus,
  isSubscriptionExpired,
  statusDaysRemaining,
  subscriptionCountdownLabel,
  subscriptionExpiredText,
  trialBadgeLabel,
  type SubscriptionStatusPayload,
} from './subscriptionPlans';

type SubscriptionStatusValue = {
  status: string | null;
  planType: string | null;
  daysRemaining: number;
  isTrial: boolean;
  isExpired: boolean;
  badgeLabel: string | null;
  countdownLabel: string | null;
  expiredText: string | null;
  refresh: () => Promise<SubscriptionStatusPayload | null>;
};

const FALLBACK: SubscriptionStatusValue = {
  status: null,
  planType: null,
  daysRemaining: 0,
  isTrial: false,
  isExpired: false,
  badgeLabel: null,
  countdownLabel: null,
  expiredText: null,
  refresh: async () => null,
};

const SubscriptionStatusContext = createContext<SubscriptionStatusValue>(FALLBACK);

const ALLOWED_WHEN_EXPIRED = ['/subscription', '/market', '/profile', '/notifications'];

function isAllowedWhenExpired(pathname: string): boolean {
  return ALLOWED_WHEN_EXPIRED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const SNAPSHOT_PREFIX = 'subscription.snapshot.v1.';
const HANDLED_PREFIX = 'subscription.expiryHandled.v1.';
const EXPIRY_DIALOG_TEXT = 'اشتراک شما به پایان رسیده است. فایل‌های ذخیره‌شده روی دستگاه پاک می‌شوند. برای ادامه از فروشگاه اشتراک تهیه کنید.';

/** Next midnight in Asia/Tehran (UTC+3:30, no DST). */
function nextTehranMidnightDelay(localNowMs: number = Date.now()): number {
  const offset = (3 * 60 + 30) * 60 * 1000;
  const tehran = new Date(localNowMs + offset);
  const nextUtc = Date.UTC(tehran.getUTCFullYear(), tehran.getUTCMonth(), tehran.getUTCDate() + 1) - offset;
  return Math.max(1000, nextUtc - localNowMs);
}

export function SubscriptionStatusProvider({ children }: React.PropsWithChildren) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const [data, setData] = useState<SubscriptionStatusPayload | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dataRef = useRef<SubscriptionStatusPayload | null>(null);
  dataRef.current = data;
  const handledRef = useRef<string | null>(null);
  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) {
      setData(null);
      return null;
    }
    try {
      const next = await fetchSubscriptionStatus();
      const receivedAt = Date.now();
      const offset = clockOffsetFromStatus(next, receivedAt);
      setClockOffsetMs(offset);
      setNowMs(receivedAt);
      setData(next);
      // Keep the last known status so expiry can be detected while offline.
      await AsyncStorage.setItem(
        `${SNAPSHOT_PREFIX}${userId}`,
        JSON.stringify({ data: next, clockOffsetMs: offset, receivedAt }),
      ).catch(() => {});
      return next;
    } catch {
      return null;
    }
  }, [userId]);

  const handleExpiry = useCallback(async (key: string) => {
    if (!userId) return;
    if (handledRef.current === key) return;
    handledRef.current = key;
    await AsyncStorage.setItem(`${HANDLED_PREFIX}${userId}`, key).catch(() => {});
    await clearPdfCache().catch(() => {});
    setCacheDownloadsBlocked(true);
    Alert.alert('پایان اشتراک', EXPIRY_DIALOG_TEXT, [{ text: 'باشه' }]);
  }, [userId]);

  // Initial load (restores the offline snapshot first) + foreground + periodic refresh + Tehran midnight.
  useEffect(() => {
    if (!userId) {
      setData(null);
      handledRef.current = null;
      setCacheDownloadsBlocked(false);
      return undefined;
    }
    let active = true;
    handledRef.current = null;
    (async () => {
      const [rawSnapshot, rawHandled] = await Promise.all([
        AsyncStorage.getItem(`${SNAPSHOT_PREFIX}${userId}`).catch(() => null),
        AsyncStorage.getItem(`${HANDLED_PREFIX}${userId}`).catch(() => null),
      ]);
      if (!active) return;
      if (rawHandled) handledRef.current = rawHandled;
      if (rawSnapshot) {
        try {
          const snapshot = JSON.parse(rawSnapshot);
          if (snapshot?.data && typeof snapshot.data === 'object') {
            setClockOffsetMs(Number(snapshot.clockOffsetMs) || 0);
            setNowMs(Date.now());
            setData(snapshot.data as SubscriptionStatusPayload);
          }
        } catch { /* ignore a corrupt snapshot */ }
      }
    })();
    refresh();
    const tick = setInterval(() => setNowMs(Date.now()), 60_000);
    const periodic = setInterval(() => { refresh(); }, 60 * 60 * 1000);
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleMidnight = () => {
      midnightTimer = setTimeout(() => {
        setNowMs(Date.now());
        refresh();
        scheduleMidnight();
      }, nextTehranMidnightDelay());
    };
    scheduleMidnight();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNowMs(Date.now());
        refresh();
      }
    });
    return () => {
      active = false;
      clearInterval(tick);
      clearInterval(periodic);
      if (midnightTimer) clearTimeout(midnightTimer);
      appStateSub.remove();
    };
  }, [userId, refresh]);

  const effectiveStatus = data ? effectiveSubscriptionStatus(data, nowMs, clockOffsetMs) : null;

  // Detects expiry from the server status, a 402 handler update, or the local clock
  // passing the stored expiresAt while offline. Clearing is idempotent per expiry period.
  useEffect(() => {
    if (!userId || !effectiveStatus) return;
    if (isSubscriptionExpired(effectiveStatus)) {
      const key = data?.expiresAt ? String(data.expiresAt) : String(data?.status ?? effectiveStatus);
      void handleExpiry(key);
      return;
    }
    if (handledRef.current !== null) {
      handledRef.current = null;
      AsyncStorage.removeItem(`${HANDLED_PREFIX}${userId}`).catch(() => {});
    }
    setCacheDownloadsBlocked(false);
  }, [userId, effectiveStatus, data?.expiresAt, data?.status, handleExpiry]);

  // Global 402 SUBSCRIPTION_EXPIRED handler from the API interceptor.
  // On shop, payment and profile screens this is a no-op: no push, no refresh.
  useEffect(() => {
    setSubscriptionExpiredHandler(() => {
      const current = dataRef.current;
      const key = current?.expiresAt ? String(current.expiresAt) : 'subscription-expired';
      void handleExpiry(key);
      if (isAllowedWhenExpired(pathnameRef.current)) return;
      refresh();
      router.push('/subscription' as Href);
    });
    return () => setSubscriptionExpiredHandler(null);
  }, [refresh, router, handleExpiry]);

  const value = useMemo<SubscriptionStatusValue>(() => {
    const status = effectiveStatus;
    const expired = isSubscriptionExpired(status);
    const daysRemaining = expired || !data ? 0 : statusDaysRemaining(data, nowMs, clockOffsetMs);
    return {
      status,
      planType: data?.planType ?? null,
      daysRemaining,
      isTrial: status === 'trial',
      isExpired: expired,
      badgeLabel: trialBadgeLabel(status),
      countdownLabel: subscriptionCountdownLabel(status, daysRemaining),
      expiredText: subscriptionExpiredText(status),
      refresh,
    };
  }, [effectiveStatus, data, nowMs, clockOffsetMs, refresh]);

  return (
    <SubscriptionStatusContext.Provider value={value}>
      {children}
    </SubscriptionStatusContext.Provider>
  );
}

export function useSubscriptionStatus(): SubscriptionStatusValue {
  return useContext(SubscriptionStatusContext);
}
