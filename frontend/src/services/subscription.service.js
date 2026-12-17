import api from '../utils/api.js';

export async function fetchMySubscription() {
  const response = await api.get('/v1/subscriptions/me');
  return response?.data?.data?.subscription ?? null;
}
