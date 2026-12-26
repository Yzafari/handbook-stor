import prisma from '../config/database.js';
import { FEATURE_VALUES, normalizePlanFeatures } from '../config/plan-features.js';
import { getActiveSubscription, toPublicSubscription } from './subscription.service.js';
import { isTrialActive } from './subscription-status.service.js';

const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

function subscriptionIsActive(subscription, now = new Date()) {
  if (!subscription || subscription.status !== 'ACTIVE') return false;
  const expiry = subscription.expiresAt ?? subscription.endDate;
  if (!expiry) return false;
  const time = new Date(expiry).getTime();
  return Number.isFinite(time) && time > now.getTime();
}

/**
 * Pure policy evaluation:
 * - ADMIN / SUPER_ADMIN always get every feature.
 * - An active subscription whose plan declares explicit features is limited to
 *   that list (server-side enforcement).
 * - A valid 7-day trial gives every feature.
 * - Otherwise access stays default-open, so no feature is locked without an
 *   explicit owner policy on the plan.
 */
export function evaluateFeatureAccess({ user, subscription, now = new Date() } = {}) {
  const role = String(user?.role ?? '').toUpperCase();
  if (ADMIN_ROLES.has(role)) {
    return { all: true, features: [...FEATURE_VALUES], reason: 'ADMIN' };
  }

  if (subscriptionIsActive(subscription, now)) {
    const planFeatures = normalizePlanFeatures(subscription.plan?.features);
    if (planFeatures.length > 0) {
      return { all: false, features: planFeatures, reason: 'PLAN' };
    }
    return { all: true, features: [...FEATURE_VALUES], reason: 'PLAN_DEFAULT_OPEN' };
  }

  if (isTrialActive(user, now)) {
    return { all: true, features: [...FEATURE_VALUES], reason: 'TRIAL' };
  }

  return { all: false, features: [], reason: 'NO_SUBSCRIPTION' };
}

async function withTrialFields(user) {
  if (!user) return user;
  if (user.trialEndsAt !== undefined || user.trialStartedAt !== undefined) return user;
  try {
    const stored = await prisma.user.findUnique({
      where: { id: user.id },
      select: { trialStartedAt: true, trialEndsAt: true },
    });
    // Only add the trial fields; keep the caller's role/identity untouched.
    return stored ? { ...user, trialStartedAt: stored.trialStartedAt, trialEndsAt: stored.trialEndsAt } : user;
  } catch {
    return user;
  }
}

export async function getUserFeatureAccess(user) {
  if (!user) return { all: false, features: [], reason: 'GUEST' };
  const accessUser = await withTrialFields(user);
  const subscription = await getActiveSubscription(user.id);
  return evaluateFeatureAccess({ user: accessUser, subscription });
}

export async function hasFeature(user, feature) {
  if (!user) return false;
  const access = await getUserFeatureAccess(user);
  return access.all || access.features.includes(feature);
}

export async function getMyFeatureAccess(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, trialStartedAt: true, trialEndsAt: true },
  });
  if (!user) return { all: false, features: [], reason: 'GUEST', subscription: null };
  const subscription = await getActiveSubscription(userId);
  const access = evaluateFeatureAccess({ user, subscription });
  return {
    ...access,
    subscription: subscription ? toPublicSubscription(subscription) : null,
  };
}
