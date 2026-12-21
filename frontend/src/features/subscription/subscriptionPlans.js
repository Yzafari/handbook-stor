import { toPersianDigits } from '../../utils/format.js';

/**
 * Standard plans shared with the mobile app and the backend seed. They use the
 * same ids so a purchase created from the fallback list matches the server plan.
 */
export const DEFAULT_PLANS = [
  { id: 'default-plan-1', name: 'اشتراک ماهانه', description: 'دسترسی یک ماهه', price: 100000, priceToman: 100000, durationDays: 30, features: [] },
  { id: 'default-plan-2', name: 'اشتراک شش‌ماهه', description: 'دسترسی شش ماهه', price: 500000, priceToman: 500000, durationDays: 180, features: [] },
  { id: 'default-plan-3', name: 'اشتراک سالانه', description: 'دسترسی یک ساله', price: 900000, priceToman: 900000, durationDays: 365, features: [] },
];

/** Persian label for a plan duration, same wording as the mobile app. */
export function planDurationLabel(durationDays) {
  const days = Number(durationDays);
  if (!Number.isFinite(days) || days <= 0) return 'نامشخص';
  if (days >= 25 && days <= 35) return 'یک‌ماهه';
  if (days >= 150 && days <= 210) return 'شش‌ماهه';
  if (days >= 330 && days <= 400) return 'یک‌ساله';
  return `${toPersianDigits(Math.round(days))} روزه`;
}

/** Orders plans shortest to longest. */
export function sortPlans(plans) {
  return [...plans].sort((a, b) => a.durationDays - b.durationDays);
}

/** Adds any missing standard plan so the purchase pages always offer all three. */
export function withDefaultPlans(plans) {
  const list = Array.isArray(plans) ? [...plans] : [];
  for (const fallback of DEFAULT_PLANS) {
    const covered = list.some((plan) => plan.id === fallback.id || Number(plan.durationDays) === fallback.durationDays);
    if (!covered) list.push(fallback);
  }
  return sortPlans(list);
}

/** Reads the active subscription out of the `/subscriptions/me` envelope. */
export function extractSubscription(payload) {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  return data?.subscription ?? null;
}

export default { DEFAULT_PLANS, planDurationLabel, sortPlans, withDefaultPlans, extractSubscription };
