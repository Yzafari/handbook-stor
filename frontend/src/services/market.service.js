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

const DEFAULT_STORE_FILE_NAME = 'store-file.xlsx';

function getFileNameFromDisposition(header) {
  if (typeof header !== 'string' || !header) return null;

  const encodedMatch = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encodedMatch) {
    try {
      return decodeURIComponent(encodedMatch[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return null;
    }
  }

  const plainMatch = /filename="?([^";]+)"?/i.exec(header);
  return plainMatch ? plainMatch[1].trim() : null;
}

export async function downloadAdminStoreFile(id) {
  const response = await api.get(
    `/v1/market/admin/stores/${encodeURIComponent(id)}/file`,
    { responseType: 'blob' }
  );
  const fileName =
    getFileNameFromDisposition(response.headers?.['content-disposition']) ||
    DEFAULT_STORE_FILE_NAME;

  return { blob: response.data, fileName };
}

export async function fetchAdminStoreDocument(storeId, name) {
  const response = await api.get(
    `/v1/market/admin/stores/${encodeURIComponent(storeId)}/documents/${encodeURIComponent(name)}`,
    { responseType: 'blob' }
  );
  return response.data;
}

export async function uploadAdminStoreFile(id, file) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await api.post(
    `/v1/market/admin/stores/${encodeURIComponent(id)}/file`,
    formData
  );
  return response.data?.data;
}

export async function fetchAdminImportHistory(params) {
  const response = await api.get('/v1/market/admin/import-history', { params });
  return {
    items: response.data?.data ?? [],
    meta: response.data?.meta ?? {}
  };
}

export async function fetchAdminImportJob(id) {
  const response = await api.get(
    `/v1/market/admin/import-history/${encodeURIComponent(id)}`
  );
  return response.data?.data;
}

export async function fetchAdminTaxRules() {
  const response = await api.get('/v1/market/admin/tax-rules');
  return response.data?.data;
}

export async function createAdminTaxRule(data) {
  const response = await api.post('/v1/market/admin/tax-rules', data);
  return response.data?.data;
}

export async function updateAdminTaxRule(id, data) {
  const response = await api.put(
    `/v1/market/admin/tax-rules/${encodeURIComponent(id)}`,
    data
  );
  return response.data?.data;
}

export async function deleteAdminTaxRule(id) {
  const response = await api.delete(
    `/v1/market/admin/tax-rules/${encodeURIComponent(id)}`
  );
  return response.data?.data;
}

export async function fetchAdminCategories() {
  const response = await api.get('/v1/market/admin/categories');
  return response.data?.data ?? [];
}

export async function createAdminCategory(data) {
  const response = await api.post('/v1/market/admin/categories', data);
  return response.data?.data;
}

export async function updateAdminCategory(id, data) {
  const response = await api.put(
    `/v1/market/admin/categories/${encodeURIComponent(id)}`,
    data
  );
  return response.data?.data;
}

export async function deleteAdminCategory(id) {
  const response = await api.delete(
    `/v1/market/admin/categories/${encodeURIComponent(id)}`
  );
  return response.data?.data;
}

export async function fetchSellerOrders() {
  const response = await api.get('/v1/market/seller/orders');
  return response.data?.data ?? [];
}

export async function shipSellerOrder(id, trackingCode) {
  const response = await api.put(
    `/v1/market/seller/orders/${encodeURIComponent(id)}/ship`,
    { trackingCode }
  );
  return response.data?.data;
}

export async function fetchAdminFinancialReports() {
  const response = await api.get('/v1/market/admin/reports/financial');
  return response.data?.data;
}

export async function fetchAdminSettings() {
  const response = await api.get('/v1/market/admin/settings');
  return response.data?.data ?? {};
}

export async function updateAdminSetting(key, value) {
  const response = await api.put('/v1/market/admin/settings', { key, value });
  return response.data?.data;
}
