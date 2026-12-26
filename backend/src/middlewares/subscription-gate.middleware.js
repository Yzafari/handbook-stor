import { optionalAuthenticate } from './auth.middleware.js';
import { AppError } from '../utils/response.util.js';
import {
  getSubscriptionStatusForUser,
  isSubscriptionExpired,
} from '../services/subscription-status.service.js';

const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

// Paths that stay open for an expired user (relative to the router mount).
// Covers auth, subscription status, plans/payment, market/shop, minimal profile,
// device auth, health and admin routes (admins bypass the gate anyway).
export const SUBSCRIPTION_ALLOWED_PREFIXES = [
  '/auth',
  '/subscription',
  '/subscriptions',
  '/plans',
  '/payment',
  '/market',
  '/users/me',
  '/devices',
  '/health',
  '/admin',
];

export function isSubscriptionGateAllowed(path = '') {
  let value = String(path || '').toLowerCase();
  // The legacy /api router runs before /api/v1, so it sees v1 paths as
  // /v1/... . Normalize them before checking the allowlist.
  if (value === '/v1') value = '/';
  else if (value.startsWith('/v1/')) value = value.slice(3);
  return SUBSCRIPTION_ALLOWED_PREFIXES.some(
    (prefix) => value === prefix || value.startsWith(`${prefix}/`),
  );
}

/**
 * Server-side subscription gate. Runs at the router level before feature routes:
 * - allowed paths pass through;
 * - requests without a token pass (the route's own authenticate answers 401);
 * - ADMIN / SUPER_ADMIN pass;
 * - an expired (or never-started) subscription gets 402 SUBSCRIPTION_EXPIRED.
 */
export async function requireActiveSubscription(req, res, next) {
  if (isSubscriptionGateAllowed(req.path)) return next();

  return optionalAuthenticate(req, res, async (authError) => {
    if (authError) return next(authError);
    if (!req.user) return next();
    if (ADMIN_ROLES.has(String(req.user.role || '').toUpperCase())) return next();

    try {
      const subscriptionStatus = await getSubscriptionStatusForUser(req.user.id);
      if (isSubscriptionExpired(subscriptionStatus.status)) {
        return next(new AppError(402, 'SUBSCRIPTION_EXPIRED', 'اشتراک شما منقضی شده است'));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  });
}
