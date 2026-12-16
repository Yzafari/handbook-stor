import api from '../utils/api.js';

// Lists the PDF files in the existing S3 bucket with signed download URLs.
export async function getStandards() {
  const response = await api.get('/v1/standards');
  const data = response?.data?.data;
  if (!data || !Array.isArray(data.items)) {
    throw new Error('فهرست استانداردهای دریافتی از سرور معتبر نیست.');
  }
  return {
    items: data.items,
    storageConfigured: data.storageConfigured === true,
    expiresIn: Number(data.expiresIn) || 3600,
  };
}

export async function getStandard(key) {
  const response = await api.get(`/v1/standards/${encodeURIComponent(key)}`);
  return response?.data?.data;
}

export async function listDocuments({ cursor, limit = 12 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get('/v1/documents', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}

export async function getDocument(id) {
  const response = await api.get(`/v1/documents/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function getDocumentOpenLink(id) {
  const response = await api.get(`/v1/documents/${encodeURIComponent(id)}/open-link`);
  const data = response?.data?.data;
  if (!data?.url) throw new Error('لینک بازکردن سند از سرور دریافت نشد.');
  return data;
}

export async function searchDocuments({ q, cursor, limit = 12, type, language } = {}) {
  const params = { q, limit };
  if (cursor) params.cursor = cursor;
  if (type) params.type = type;
  if (language) params.language = language;
  const response = await api.get('/v1/search', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}
