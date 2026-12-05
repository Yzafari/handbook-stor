import { api } from '../utils/api.js';

export async function fetchAdminMarketStores(params) {
  const response = await api.get('/v1/market/admin/stores', { params });
  return {
    items: response.data?.data ?? [],
    meta: response.data?.meta ?? {}
  };
}

export async function fetchAdminMarketStore(id) {
  const response = await api.get(
    `/v1/market/admin/stores/${encodeURIComponent(id)}`
  );
  return response.data?.data;
}

export async function runAdminMarketStoreAction(id, action, reason) {
  const response = await api.post(
    `/v1/market/admin/stores/${encodeURIComponent(id)}/${action}`,
    { reason }
  );
  return response.data?.data;
}

export async function setAdminMarketStorePriceMode(id, mode, reason) {
  const response = await api.put(
    `/v1/market/admin/stores/${encodeURIComponent(id)}/price-mode`,
    { mode, reason }
  );
  return response.data?.data;
}
