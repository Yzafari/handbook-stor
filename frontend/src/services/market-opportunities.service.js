import api from '../utils/api.js';

export async function fetchAuctions() {
  const response = await api.get('/v1/market/auctions');
  return response?.data?.data ?? [];
}

export async function fetchJobs() {
  const response = await api.get('/v1/market/jobs');
  return response?.data?.data ?? [];
}

export async function createJobAd(input) {
  const response = await api.post('/v1/market/job-ads', input);
  return response?.data?.data;
}

export async function fetchMyJobAds() {
  const response = await api.get('/v1/market/job-ads/mine');
  const data = response?.data?.data;
  return Array.isArray(data) ? data : [];
}
