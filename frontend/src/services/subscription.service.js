import api from '../utils/api.js';
import { extractSubscription } from '../features/subscription/subscriptionPlans.js';

export async function fetchMySubscription() {
  const response = await api.get('/v1/subscriptions/me');
  return extractSubscription(response?.data);
}

/** Server-computed subscription/trial status (GET /subscription/status). */
export async function fetchSubscriptionStatus() {
  const response = await api.get('/subscription/status');
  return response?.data?.data ?? null;
}
