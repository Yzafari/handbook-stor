import { api } from '../utils/api.js';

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

export async function downloadMyStoreFile() {
  const response = await api.get('/v1/market/store/file', { responseType: 'blob' });
  const fileName =
    getFileNameFromDisposition(response.headers?.['content-disposition']) ||
    DEFAULT_STORE_FILE_NAME;

  return { blob: response.data, fileName };
}

export async function uploadMyStoreFile(file) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await api.post('/v1/market/store/file', formData);
  return response.data?.data;
}

export async function fetchMyImportHistory() {
  const response = await api.get('/v1/market/store/import-history');
  return response.data?.data ?? [];
}

export async function fetchMyImportJob(id) {
  const response = await api.get(`/v1/market/store/import-history/${encodeURIComponent(id)}`);
  return response.data?.data;
}
