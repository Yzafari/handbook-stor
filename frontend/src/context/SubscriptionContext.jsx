import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from './AuthContext.jsx';
import { fetchSubscriptionStatus } from '../services/subscription.service.js';
import {
  isAllowedWhenExpiredPath,
  clockOffsetFromStatus,
  countdownText,
  daysRemainingAt,
  effectiveStatus,
  isActiveStatus,
  isExpiredStatus,
  isExpiringStatus,
  isTrialStatus,
  nextTehranMidnightDelay,
  shouldShowCountdown,
  SUBSCRIPTION_EXPIRED_MESSAGE,
} from '../features/subscription/subscriptionStatus.js';

export const SubscriptionContext = createContext(null);

export function SubscriptionProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location.pathname);
  locationRef.current = location.pathname;

  const [data, setData] = useState(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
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
  }, [isAuthenticated, user?.id]);

  // Initial fetch + foreground/focus + regular refresh + Tehran midnight.
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setData(null);
      return undefined;
    }
    let active = true;
    setLoading(true);
    refresh().finally(() => { if (active) setLoading(false); });

    const tick = setInterval(() => setNowMs(Date.now()), 60_000);
    const periodic = setInterval(() => { refresh(); }, 60 * 60 * 1000);

    let midnightTimer = null;
    const scheduleMidnight = () => {
      midnightTimer = setTimeout(() => {
        setNowMs(Date.now());
        refresh();
        scheduleMidnight();
      }, nextTehranMidnightDelay());
    };
    scheduleMidnight();

    const onForeground = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
      refresh();
    };
    document.addEventListener('visibilitychange', onForeground);
    window.addEventListener('focus', onForeground);

    return () => {
      active = false;
      clearInterval(tick);
      clearInterval(periodic);
      if (midnightTimer) clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onForeground);
      window.removeEventListener('focus', onForeground);
    };
  }, [isAuthenticated, user?.id, refresh]);

  // Refresh on navigation so a completed purchase opens access right away.
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    refresh();
  }, [location.pathname, isAuthenticated, user?.id, refresh]);

  // Refresh requested after a successful payment (no redirect).
  useEffect(() => {
    const handler = () => { refresh(); };
    window.addEventListener('subscription:refresh', handler);
    return () => window.removeEventListener('subscription:refresh', handler);
  }, [refresh]);

  // Global 402 SUBSCRIPTION_EXPIRED handler from the API interceptor.
  // On shop, payment and profile pages this is a no-op: no redirect, no refresh.
  useEffect(() => {
    const handler = (event) => {
      if (isAllowedWhenExpiredPath(locationRef.current)) return;
      navigate('/pricing?expired=1', {
        state: { message: event?.detail || SUBSCRIPTION_EXPIRED_MESSAGE },
      });
      refresh();
    };
    window.addEventListener('subscription:expired', handler);
    return () => window.removeEventListener('subscription:expired', handler);
  }, [navigate, refresh]);

  const value = useMemo(() => {
    const status = data ? effectiveStatus(data, nowMs, clockOffsetMs) : null;
    const rawDays = data ? daysRemainingAt(data, nowMs, clockOffsetMs) : 0;
    const expired = isExpiredStatus(status);
    const daysRemaining = expired ? 0 : rawDays;
    const showCountdown = shouldShowCountdown(status, daysRemaining);
    return {
      statusData: data,
      status,
      planType: data?.planType ?? null,
      expiresAt: data?.expiresAt ?? null,
      serverTime: data?.serverTime ?? null,
      daysRemaining,
      isTrial: isTrialStatus(status),
      isExpired: expired,
      isExpiring: isExpiringStatus(status),
      isActive: isActiveStatus(status),
      showCountdown,
      countdownText: showCountdown ? countdownText(daysRemaining) : '',
      loading,
      refresh,
    };
  }, [data, nowMs, clockOffsetMs, loading, refresh]);

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}
