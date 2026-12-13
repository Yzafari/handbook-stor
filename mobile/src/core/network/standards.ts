import { api } from './api';

export type StandardCategory = 'توانیر' | 'ایمنی' | 'تجهیزات' | 'طراحی';

export type StandardFile = {
  id: string;
  category: StandardCategory | string;
  code: string;
  title: string;
  summary: string;
  fileName: string;
  mimeType: string;
  /** آدرس کامل فایل روی سکوکلاود؛ تا وقتی سرور تنظیم نشده باشد null است. */
  downloadUrl: string | null;
  available: boolean;
};

export type StandardsList = {
  items: StandardFile[];
  storageConfigured: boolean;
};

function readStandard(data: any): StandardFile {
  if (!data || typeof data.id !== 'string' || typeof data.title !== 'string') {
    throw new Error('ساختار استاندارد دریافتی از سرور معتبر نیست');
  }
  return {
    id: data.id,
    category: typeof data.category === 'string' ? data.category : 'طراحی',
    code: typeof data.code === 'string' ? data.code : '',
    title: data.title,
    summary: typeof data.summary === 'string' ? data.summary : '',
    fileName: typeof data.fileName === 'string' ? data.fileName : '',
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'application/pdf',
    downloadUrl: typeof data.downloadUrl === 'string' ? data.downloadUrl : null,
    available: data.available === true,
  };
}

/** فهرست استانداردها و لینک دانلود هر فایل را از سرور می‌گیرد. */
export async function getStandards(): Promise<StandardsList> {
  const response = await api.get('/standards');
  const data = response.data?.data;

  if (!data || !Array.isArray(data.items)) {
    throw new Error('فهرست استانداردهای دریافتی از سرور معتبر نیست');
  }

  return {
    items: data.items.map(readStandard),
    storageConfigured: data.storageConfigured === true,
  };
}
