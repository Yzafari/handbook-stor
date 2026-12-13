import { api } from './api';

export type StandardFile = {
  id: string;
  key: string;
  fileName: string;
  size: number;
  lastModified: string | null;
  downloadUrl: string;
  available: boolean;
};

export type StandardsList = {
  items: StandardFile[];
  storageConfigured: boolean;
  expiresIn: number;
};

function readStandard(data: any): StandardFile {
  if (!data || typeof data.key !== 'string' || typeof data.downloadUrl !== 'string') {
    throw new Error('ساختار استاندارد دریافتی از سرور معتبر نیست');
  }
  return {
    id: data.key,
    key: data.key,
    fileName: typeof data.fileName === 'string' ? data.fileName : data.key.split('/').pop() || data.key,
    size: Number.isFinite(Number(data.size)) ? Number(data.size) : 0,
    lastModified: typeof data.lastModified === 'string' ? data.lastModified : null,
    downloadUrl: data.downloadUrl,
    available: true,
  };
}

/** فهرست PDF های باکت را با لینک امضاشده از سرور می‌گیرد. */
export async function getStandards(): Promise<StandardsList> {
  const response = await api.get('/standards');
  const data = response.data?.data;

  if (!data || !Array.isArray(data.items)) {
    throw new Error('فهرست استانداردهای دریافتی از سرور معتبر نیست');
  }

  return {
    items: data.items.map(readStandard),
    storageConfigured: data.storageConfigured === true,
    expiresIn: Number(data.expiresIn) || 3600,
  };
}