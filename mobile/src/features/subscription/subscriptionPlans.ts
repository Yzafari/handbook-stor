/**
 * Pure helpers for the subscription purchase screen.
 *
 * This file has no React Native or Expo imports so the duplication rules and
 * labels can be tested with plain `node --test`, the same way the calculator
 * and safety services are tested.
 */

export type SubscriptionPlan = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  priceToman: number;
  durationDays: number;
  features: string[];
};

export type MySubscription = {
  id?: string;
  status?: string;
  source?: string;
  isGift?: boolean;
  startDate?: string;
  endDate?: string;
  expiresAt?: string;
  startsAt?: string;
  endsAt?: string;
  daysRemaining?: number;
  planName?: string | null;
  plan?: { name?: string | null; durationDays?: number | null } | null;
};

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Latin digits to Persian digits for display. */
export function toPersianNumber(value: number | string): string {
  return String(value).replace(/\d/g, digit => PERSIAN_DIGITS[Number(digit)]);
}

/**
 * Persian label for the duration of a plan. The backend seed uses 30, 180 and
 * 365 days; any other duration falls back to a day count so new plans stay
 * readable without a code change.
 */
export function planDurationLabel(durationDays: number): string {
  const days = Number(durationDays);
  if (!Number.isFinite(days) || days <= 0) return 'نامشخص';
  if (days >= 25 && days <= 35) return 'یک‌ماهه';
  if (days >= 150 && days <= 210) return 'شش‌ماهه';
  if (days >= 330 && days <= 400) return 'یک‌ساله';
  return `${toPersianNumber(Math.round(days))} روزه`;
}

/** Formats a Toman price the same way the web version does. */
export function formatToman(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'مبلغ نامشخص';
  const number = Number(value);
  if (!Number.isFinite(number)) return 'مبلغ نامشخص';
  return `${new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(number)} تومان`;
}

/**
 * Standard plans that the purchase page must always offer: one month, six
 * months and one year. They use the ids seeded by the backend so payment
 * requests match the server plans.
 */
export const DEFAULT_PLANS: SubscriptionPlan[] = [
  { id: 'default-plan-1', name: 'اشتراک ماهانه', description: 'دسترسی یک ماهه', price: 100000, priceToman: 100000, durationDays: 30, features: [] },
  { id: 'default-plan-2', name: 'اشتراک شش‌ماهه', description: 'دسترسی شش ماهه', price: 500000, priceToman: 500000, durationDays: 180, features: [] },
  { id: 'default-plan-3', name: 'اشتراک سالانه', description: 'دسترسی یک ساله', price: 900000, priceToman: 900000, durationDays: 365, features: [] },
];

/**
 * Adds any missing standard plan (one month, six months, one year) to the
 * plans returned by the server, so the purchase page always offers all three.
 */
export function withDefaultPlans(plans: SubscriptionPlan[]): SubscriptionPlan[] {
  const result = [...plans];
  for (const fallback of DEFAULT_PLANS) {
    const covered = result.some(plan => plan.id === fallback.id || plan.durationDays === fallback.durationDays);
    if (!covered) result.push(fallback);
  }
  return result.sort((a, b) => a.durationDays - b.durationDays);
}

/**
 * Accepts the `/plans` response in any of its shapes (array, `{ data: [] }`
 * or `{ items: [] }`), drops rows without an id or a positive duration, fills
 * missing fields and orders plans from the shortest to the longest.
 */
export function normalizePlans(raw: unknown): SubscriptionPlan[] {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? (() => {
          const record = raw as Record<string, unknown>;
          if (Array.isArray(record.items)) return record.items;
          if (Array.isArray(record.plans)) return record.plans;
          if (Array.isArray(record.data)) return record.data;
          return [];
        })()
      : [];

  const plans: SubscriptionPlan[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;

    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const durationDays = Number(record.durationDays ?? record.duration);
    if (!id || !Number.isFinite(durationDays) || durationDays <= 0) continue;

    const rawPrice = Number(record.price);
    const rawPriceToman = Number(record.priceToman ?? record.price);
    const price = Number.isFinite(rawPrice) ? rawPrice : (Number.isFinite(rawPriceToman) ? rawPriceToman : 0);
    const priceToman = Number.isFinite(rawPriceToman) ? rawPriceToman : price;
    const name = typeof record.name === 'string' && record.name.trim()
      ? record.name.trim()
      : `اشتراک ${planDurationLabel(durationDays)}`;
    const description = typeof record.description === 'string' && record.description.trim()
      ? record.description.trim()
      : null;
    const features = Array.isArray(record.features)
      ? record.features.filter((feature): feature is string => typeof feature === 'string' && feature.trim().length > 0)
      : [];

    plans.push({ id, name, description, price, priceToman, durationDays, features });
  }

  return plans.sort((a, b) => a.durationDays - b.durationDays);
}

/** Reads the active subscription out of the `/subscriptions/me` envelope. */
export function extractSubscription(payload: unknown): MySubscription | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as Record<string, any>;
  const data = body.data && typeof body.data === 'object' ? body.data : body;
  const sub = data.subscription ?? data;
  if (!sub || typeof sub !== 'object') return null;
  if (!sub.id && !sub.expiresAt && !sub.endDate && !sub.endsAt && !sub.planName && !sub.plan) return null;
  return sub as MySubscription;
}

export function isGiftSubscription(sub: MySubscription | null): boolean {
  if (!sub) return false;
  if (typeof sub.isGift === 'boolean') return sub.isGift;
  return sub.source === 'GIFT';
}

/** End date from either the new `expiresAt` field or the legacy `endDate`. */
export function subscriptionEnd(sub: MySubscription | null): Date | null {
  const raw = sub?.expiresAt ?? sub?.endDate ?? sub?.endsAt;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function subscriptionDaysLeft(sub: MySubscription | null, now: Date = new Date()): number {
  if (!sub) return 0;
  if (typeof sub.daysRemaining === 'number' && Number.isFinite(sub.daysRemaining)) {
    return Math.max(0, Math.trunc(sub.daysRemaining));
  }
  const end = subscriptionEnd(sub);
  if (!end) return 0;
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86400000));
}

export function subscriptionPlanName(sub: MySubscription | null): string {
  const name = sub?.plan?.name || sub?.planName;
  return typeof name === 'string' && name.trim() ? name.trim() : 'طرح اشتراک';
}

/**
 * A 4xx answer, other than the retryable codes, proves the gateway never
 * accepted the request. Only then a fresh idempotency key may be created; for
 * network errors, 5xx and 408/409/429 the old key must be reused so a retry
 * cannot create a second payment.
 */
export function shouldResetPaymentKey(status: number | undefined): boolean {
  return typeof status === 'number' && status >= 400 && status < 500 && ![408, 409, 429].includes(status);
}
