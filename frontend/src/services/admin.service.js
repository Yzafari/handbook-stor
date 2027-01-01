import { api } from '../utils/api.js';

function listEnvelope(response) {
  return { items: response?.data?.data ?? [], meta: response?.data?.meta ?? {} };
}

export async function fetchAdminStats() {
  const response = await api.get('/admin/stats');
  return response.data?.data ?? response.data;
}

export async function fetchDashboardStats() {
  const response = await api.get('/admin/dashboard-stats');
  return response.data?.data ?? response.data;
}

export async function fetchRevenueStats(days = 30) {
  const response = await api.get('/admin/stats/revenue', { params: { days } });
  const data = response.data?.data ?? {};
  return { items: data.items ?? data.series ?? [], range: data.range };
}

export async function fetchAdminPayments(params = {}) {
  return listEnvelope(await api.get('/admin/payments', { params }));
}

export async function fetchAdminPayment(id) {
  const response = await api.get(`/admin/payments/${encodeURIComponent(id)}`);
  return response.data?.data ?? response.data;
}

export async function fetchAuditLogs(params = {}) {
  return listEnvelope(await api.get('/admin/audit-logs', { params }));
}

export async function fetchLoginAttempts(params = {}) {
  const response = await api.get('/admin/login-attempts', { params });
  const data = response?.data?.data ?? {};
  return {
    items: Array.isArray(data.items) ? data.items : [],
    summary: Array.isArray(data.summary) ? data.summary : [],
    meta: response?.data?.meta ?? {},
  };
}

export async function fetchAdminUser(id) {
  const response = await api.get(`/admin/users/${encodeURIComponent(id)}`);
  return response.data?.data ?? response.data;
}

export async function fetchAdminUsers(params = {}) {
  return listEnvelope(await api.get('/admin/users', { params }));
}

export async function issuePasswordResetLink(id) {
  const response = await api.post(`/admin/users/${encodeURIComponent(id)}/password-reset`);
  return response.data?.data ?? response.data;
}

export async function resetUserSubscription(id) {
  const response = await api.post(`/admin/users/${encodeURIComponent(id)}/reset-subscription`);
  return response.data?.data ?? response.data;
}

export async function updateAdminUser(id, userData) {
  const response = await api.patch(`/admin/users/${encodeURIComponent(id)}`, userData);
  return response.data?.data ?? response.data;
}

export async function checkSubscriptionCode(code) {
  const response = await api.get('/admin/subscriptions/check-code', { params: { code } });
  return response.data?.data ?? response.data;
}

export async function updateSubscriptionCode(id, subscriptionCode) {
  const response = await api.patch(`/admin/subscriptions/${encodeURIComponent(id)}/code`, { subscriptionCode });
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function grantGiftSubscription(payload) {
  const response = await api.post('/admin/subscriptions/gift', payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function fetchAdminPlans() {
  const response = await api.get('/admin/plans');
  return response.data?.data ?? response.data ?? [];
}

export async function updateAdminPlan(id, payload) {
  const response = await api.patch(`/admin/plans/${encodeURIComponent(id)}`, payload);
  return response.data?.data?.plan ?? response.data?.data ?? response.data;
}

export async function fetchAdminSubscriptions(params = {}) {
  return listEnvelope(await api.get('/admin/subscriptions', { params }));
}

export async function fetchAdminSubscription(id) {
  const response = await api.get(`/admin/subscriptions/${encodeURIComponent(id)}`);
  return response.data?.data ?? response.data;
}

export async function extendAdminSubscription(id, payload) {
  const response = await api.post(`/admin/subscriptions/${encodeURIComponent(id)}/extend`, payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function updateAdminSubscriptionDates(id, payload) {
  const response = await api.patch(`/admin/subscriptions/${encodeURIComponent(id)}/dates`, payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function suspendAdminSubscription(id, payload = {}) {
  const response = await api.post(`/admin/subscriptions/${encodeURIComponent(id)}/suspend`, payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function resumeAdminSubscription(id, payload = {}) {
  const response = await api.post(`/admin/subscriptions/${encodeURIComponent(id)}/resume`, payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function cancelAdminSubscription(id, payload = {}) {
  const response = await api.post(`/admin/subscriptions/${encodeURIComponent(id)}/cancel`, payload);
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}

export async function activatePaidSubscription(paymentId) {
  const response = await api.post('/admin/subscriptions/activate-payment', { paymentId });
  return response.data?.data?.subscription ?? response.data?.data ?? response.data;
}
