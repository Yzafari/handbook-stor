import api from '../utils/api.js';
import { extractSubscription } from '../features/subscription/subscriptionPlans.js';

export async function fetchMySubscription() {
  const response = await api.get('/v1/subscriptions/me');
  return extractSubscription(response?.data);
}
