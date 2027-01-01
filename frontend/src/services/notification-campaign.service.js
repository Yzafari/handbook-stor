import api from '../utils/api.js';

function listEnvelope(response) {
  return { items: response?.data?.data ?? [], meta: response?.data?.meta ?? {} };
}

export async function fetchCampaigns(params = {}) {
  return listEnvelope(await api.get('/notification-campaigns', { params }));
}

export async function createCampaign(payload) {
  const response = await api.post('/notification-campaigns', payload);
  return response?.data?.data ?? response?.data;
}

export async function updateCampaign(id, payload) {
  const response = await api.patch(`/notification-campaigns/${encodeURIComponent(id)}`, payload);
  return response?.data?.data ?? response?.data;
}

export async function scheduleCampaign(id, scheduledAt) {
  const response = await api.post(`/notification-campaigns/${encodeURIComponent(id)}/schedule`, { scheduledAt });
  return response?.data?.data ?? response?.data;
}

export async function sendCampaignNow(id) {
  const response = await api.post(`/notification-campaigns/${encodeURIComponent(id)}/send-now`);
  return response?.data?.data ?? response?.data;
}

export async function cancelCampaign(id) {
  const response = await api.post(`/notification-campaigns/${encodeURIComponent(id)}/cancel`);
  return response?.data?.data ?? response?.data;
}

export async function fetchCampaign(id) {
  const response = await api.get(`/notification-campaigns/${encodeURIComponent(id)}`);
  return response?.data?.data ?? response?.data;
}

export async function fetchCampaignDeliveries(id, params = {}) {
  return listEnvelope(await api.get(`/notification-campaigns/${encodeURIComponent(id)}/deliveries`, { params }));
}

export async function fetchCampaignReport(id) {
  const response = await api.get(`/notification-campaigns/${encodeURIComponent(id)}/report`);
  return response?.data?.data ?? response?.data;
}

export async function previewAudience(payload) {
  const response = await api.post('/notification-campaigns/preview', { audience: payload });
  return response?.data?.data ?? response?.data;
}

export async function fetchTargetingOptions() {
  const response = await api.get('/meta/targeting-options');
  return response?.data?.data ?? response?.data;
}

export async function targetedPreview(payload) {
  const response = await api.post('/admin/notifications/targeted/preview', payload);
  return response?.data?.data ?? response?.data;
}

export async function targetedSend(payload) {
  const response = await api.post('/admin/notifications/targeted/send', payload);
  return response?.data?.data ?? response?.data;
}
PY