import api from '../utils/api.js';

export async function listUsefulServices({ category, search } = {}) {
  const params = {};
  if (category) params.category = category;
  if (search) params.search = search;
  const response = await api.get('/v1/services', { params });
  return response?.data?.data ?? [];
}

export async function listServiceCategories() {
  const response = await api.get('/v1/services/categories');
  return response?.data?.data ?? [];
}

export async function trackServiceUse(id) {
  try { await api.post(`/v1/services/${encodeURIComponent(id)}/use`); } catch { /* ignore */ }
}

// Admin
export async function adminListServices({ category, status, search } = {}) {
  const params = {};
  if (category) params.category = category;
  if (status) params.status = status;
  if (search) params.search = search;
  const response = await api.get('/admin/services', { params });
  return response?.data?.data ?? [];
}

export async function adminGetService(id) {
  const response = await api.get(`/admin/services/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function adminCreateService(input) {
  const response = await api.post('/admin/services', input);
  return response?.data?.data?.item ?? response?.data?.data;
}

export async function adminUpdateService(id, input) {
  const response = await api.patch(`/admin/services/${encodeURIComponent(id)}`, input);
  return response?.data?.data?.item ?? response?.data?.data;
}

export async function adminToggleService(id, isActive, reason) {
  const response = await api.post(`/admin/services/${encodeURIComponent(id)}/toggle`, { isActive, reason });
  return response?.data?.data?.item ?? response?.data?.data;
}

export async function adminDeleteService(id) {
  await api.delete(`/admin/services/${encodeURIComponent(id)}`);
}

export async function adminListServiceCategories() {
  const response = await api.get('/admin/services/categories');
  return response?.data?.data ?? [];
}

export async function adminCreateServiceCategory(input) {
  const response = await api.post('/admin/services/categories', input);
  return response?.data?.data?.category ?? response?.data?.data;
}

export async function adminUpdateServiceCategory(id, input) {
  const response = await api.patch(`/admin/services/categories/${encodeURIComponent(id)}`, input);
  return response?.data?.data?.category ?? response?.data?.data;
}

export async function adminDeleteServiceCategory(id) {
  await api.delete(`/admin/services/categories/${encodeURIComponent(id)}`);
}