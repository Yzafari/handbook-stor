import { api } from './api';

export type ServiceKind = 'LINK' | 'API';

export type UsefulService = {
  id: string;
  kind: ServiceKind | string;
  title: string;
  description: string | null;
  url: string | null;
  endpoint: string | null;
  category: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  docsUrl: string | null;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ServiceCategory = {
  key: string;
  label: string;
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const optionalText = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const numberOrZero = (value: unknown): number => (Number.isFinite(Number(value)) ? Number(value) : 0);

function readService(data: any): UsefulService {
  return {
    id: text(data?.id),
    kind: text(data?.kind) || 'LINK',
    title: text(data?.title),
    description: optionalText(data?.description),
    url: optionalText(data?.url),
    endpoint: optionalText(data?.endpoint),
    category: text(data?.category),
    icon: optionalText(data?.icon),
    sortOrder: numberOrZero(data?.sortOrder),
    isActive: data?.isActive === true,
    docsUrl: optionalText(data?.docsUrl),
    usageCount: numberOrZero(data?.usageCount),
    createdAt: text(data?.createdAt),
    updatedAt: text(data?.updatedAt),
  };
}

export async function listUsefulServices(params?: { category?: string; search?: string }): Promise<UsefulService[]> {
  const query: Record<string, string> = {};
  if (params?.category) query.category = params.category;
  if (params?.search) query.search = params.search;
  const response = await api.get('/services', { params: query });
  const data = response.data?.data;
  if (!Array.isArray(data)) throw new Error('فهرست خدمات دریافتی از سرور معتبر نیست');
  return data.map(readService);
}

export async function listServiceCategories(): Promise<ServiceCategory[]> {
  const response = await api.get('/services/categories');
  const data = response.data?.data;
  if (!Array.isArray(data)) return [];
  return data.map((c: any) => ({ key: text(c?.key), label: text(c?.label) || text(c?.key) }));
}

export async function trackServiceUse(id: string): Promise<void> {
  try {
    await api.post(`/services/${encodeURIComponent(id)}/use`);
  } catch {
    // ignore usage tracking failures
  }
}