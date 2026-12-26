import { describe, it, expect } from 'vitest';
import {
  clockOffsetFromStatus,
  countdownText,
  daysRemainingAt,
  effectiveStatus,
  isAllowedWhenExpiredPath,
  nextTehranMidnightDelay,
  notifySubscriptionRefresh,
  shouldShowCountdown,
} from './subscriptionStatus.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SERVER_NOW = Date.parse('2026-12-26T10:00:00.000Z');

describe('subscription status helpers', () => {
  it('uses the server clock so a wrong device clock does not change days remaining', () => {
    const data = {
      status: 'trial',
      expiresAt: new Date(SERVER_NOW + 7 * DAY_MS).toISOString(),
      serverTime: new Date(SERVER_NOW).toISOString(),
      daysRemaining: 7,
    };
    const localReceivedAt = SERVER_NOW + 12 * 60 * 60 * 1000;
    const offset = clockOffsetFromStatus(data, localReceivedAt);
    expect(offset).toBe(12 * 60 * 60 * 1000);
    expect(daysRemainingAt(data, localReceivedAt, offset)).toBe(7);
    expect(daysRemainingAt(data, localReceivedAt + DAY_MS, offset)).toBe(6);
    // After expiry the value never goes negative.
    expect(daysRemainingAt(data, SERVER_NOW + 9 * DAY_MS, offset)).toBe(0);
  });

  it('shows the countdown only for 1..10 days and hides it above 10', () => {
    expect(shouldShowCountdown('expiring', 10)).toBe(true);
    expect(shouldShowCountdown('expiring', 1)).toBe(true);
    expect(shouldShowCountdown('trial', 7)).toBe(true);
    expect(shouldShowCountdown('active', 11)).toBe(false);
    expect(shouldShowCountdown('expired', 0)).toBe(false);
    expect(countdownText(7)).toBe('۷ روز مانده به پایان اشتراک');
  });

  it('marks a trial or paid subscription expired once the expiry has passed', () => {
    const data = {
      status: 'trial',
      expiresAt: new Date(SERVER_NOW + 1000).toISOString(),
      serverTime: new Date(SERVER_NOW).toISOString(),
    };
    expect(effectiveStatus(data, SERVER_NOW, 0)).toBe('trial');
    expect(effectiveStatus(data, SERVER_NOW + 5000, 0)).toBe('expired');
  });

  it('does not redirect or refresh on shop, payment and profile pages', () => {
    for (const path of ['/pricing', '/checkout/plan-1', '/market', '/market/cart', '/payment/result', '/profile', '/subscription']) {
      expect(isAllowedWhenExpiredPath(path)).toBe(true);
    }
    for (const path of ['/tools', '/projects', '/dashboard', '/safety']) {
      expect(isAllowedWhenExpiredPath(path)).toBe(false);
    }
  });

  it('notifySubscriptionRefresh dispatches a refresh event without navigation', () => {
    const listener = vi.fn();
    window.addEventListener('subscription:refresh', listener);
    notifySubscriptionRefresh();
    window.removeEventListener('subscription:refresh', listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('schedules the next refresh at Tehran midnight', () => {
    // 2026-12-26 20:00 UTC is 2026-12-26 23:30 in Tehran; next midnight is in 30 minutes.
    const now = Date.parse('2026-12-26T20:00:00.000Z');
    expect(nextTehranMidnightDelay(now)).toBe(30 * 60 * 1000);
  });
});
