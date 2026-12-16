import { api } from '../utils/api.js';

export async function fetchSellerProducts({ page = 1, limit = 20, includeDeleted = false, q, status } = {}) {
  const params = { page, limit };
  if (includeDeleted) params.includeDeleted = 'true';
  if (q) params.q = q;
  if (status) params.status = status;

  const response = await api.get('/v1/market/seller/products', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}

export async function fetchSellerProduct(id) {
  const response = await api.get(`/v1/market/seller/products/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function createSellerProduct(data) {
  const response = await api.post('/v1/market/seller/products', data);
  return response?.data?.data;
}

export async function updateSellerProduct(id, data) {
  const response = await api.put(`/v1/market/seller/products/${encodeURIComponent(id)}`, data);
  return response?.data?.data;
}

export async function deleteSellerProduct(id) {
  const response = await api.delete(`/v1/market/seller/products/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function fetchSellerCategories() {
  const response = await api.get('/v1/market/categories');
  return response?.data?.data ?? [];
}
