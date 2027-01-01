import api from '../utils/api.js';

export async function listJobAds(status) {
  const params = status ? { status } : undefined;
  const response = await api.get('/v1/market/admin/job-ads', { params });
  const data = response?.data?.data;
  return Array.isArray(data) ? data : [];
}

export async function approveJobAd(id, reviewNote) {
  const response = await api.patch(
    `/v1/market/admin/job-ads/${encodeURIComponent(id)}/approve`,
    { reviewNote },
  );
  return response?.data?.data;
}

export async function rejectJobAd(id, reviewNote) {
  const response = await api.patch(
    `/v1/market/admin/job-ads/${encodeURIComponent(id)}/reject`,
    { reviewNote },
  );
  return response?.data?.data;
}

export async function updateJobAd(id, payload) {
  const response = await api.patch(
    `/v1/market/admin/job-ads/${encodeURIComponent(id)}`,
    payload,
  );
  return response?.data?.data;
}
