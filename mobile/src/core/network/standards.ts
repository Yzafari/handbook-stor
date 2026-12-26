import { api } from './api';

export type StandardFile = {
  id: string;
  key: string;
  fileId: string;
  fileName: string;
  size: number;
  fileSize: number;
  lastModified: string | null;
  updatedAt: string | null;
  version: string | null;
  contentHash: string | null;
  etag: string | null;
  contentType: string;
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
  const size = Number.isFinite(Number(data.size ?? data.fileSize)) ? Number(data.size ?? data.fileSize) : 0;
  const updatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : (typeof data.lastModified === 'string' ? data.lastModified : null);
  const version = typeof data.version === 'string' && data.version
    ? data.version
    : (typeof data.contentHash === 'string' && data.contentHash
      ? data.contentHash
      : (typeof data.etag === 'string' && data.etag ? data.etag.replace(/"/g, '') : updatedAt));
  return {
    id: data.key,
    key: data.key,
    fileId: typeof data.fileId === 'string' ? data.fileId : data.key,
    fileName: typeof data.fileName === 'string' ? data.fileName : data.key.split('/').pop() || data.key,
    size,
    fileSize: size,
    lastModified: updatedAt,
    updatedAt,
    version,
    contentHash: typeof data.contentHash === 'string' ? data.contentHash : version,
    etag: typeof data.etag === 'string' ? data.etag : null,
    contentType: typeof data.contentType === 'string' ? data.contentType : 'application/pdf',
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