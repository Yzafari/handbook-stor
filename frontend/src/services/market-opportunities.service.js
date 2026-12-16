import api from '../utils/api.js';

export async function fetchAuctions() {
  const response = await api.get('/v1/market/auctions');
  return response?.data?.data ?? [];
}

export async function fetchJobs() {
  const response = await api.get('/v1/market/jobs');
  return response?.data?.data ?? [];
}
