import asyncHandler from '../utils/asyncHandler.util.js';
import { ok } from '../utils/response.util.js';
import * as subscriptionService from '../services/subscription.service.js';
import { getSubscriptionStatusForUser } from '../services/subscription-status.service.js';

export const mySubscription = asyncHandler(async (req, res) => {
  const subscription = await subscriptionService.getActiveSubscription(req.user.id);
  return ok(res, { subscription });
});

export const subscriptionStatus = asyncHandler(async (req, res) => {
  const status = await getSubscriptionStatusForUser(req.user.id);
  return ok(res, status);
});
