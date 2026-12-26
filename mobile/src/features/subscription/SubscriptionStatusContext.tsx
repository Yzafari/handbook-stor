import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';

import { useAuth } from '../../core/auth/AuthContext';
import { setSubscriptionExpiredHandler } from '../../core/network/api';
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

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setData(null);
      return null;
    }
    try {
      const next = await fetchSubscriptionStatus();
      const receivedAt = Date.now();
      setClockOffsetMs(clockOffsetFromStatus(next, receivedAt));
      setNowMs(receivedAt);
      setData(next);
      return next;
    } catch {
      return null;
    }
  }, [user?.id]);

  // Initial load + foreground + periodic refresh + Tehran midnight.
  useEffect(() => {
    if (!user?.id) {
      setData(null);
      return undefined;
    }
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
      clearInterval(tick);
      clearInterval(periodic);
      if (midnightTimer) clearTimeout(midnightTimer);
      appStateSub.remove();
    };
  }, [user?.id, refresh]);

  // Global 402 SUBSCRIPTION_EXPIRED handler from the API interceptor.
  // On shop, payment and profile screens this is a no-op: no push, no refresh.
  useEffect(() => {
    setSubscriptionExpiredHandler(() => {
      if (isAllowedWhenExpired(pathnameRef.current)) return;
      refresh();
      router.push('/subscription' as Href);
    });
    return () => setSubscriptionExpiredHandler(null);
  }, [refresh, router]);

  const value = useMemo<SubscriptionStatusValue>(() => {
    const status = data ? effectiveSubscriptionStatus(data, nowMs, clockOffsetMs) : null;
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
  }, [data, nowMs, clockOffsetMs, refresh]);

  return (
    <SubscriptionStatusContext.Provider value={value}>
      {children}
    </SubscriptionStatusContext.Provider>
  );
}

export function useSubscriptionStatus(): SubscriptionStatusValue {
  return useContext(SubscriptionStatusContext);
}
