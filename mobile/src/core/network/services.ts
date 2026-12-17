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

function readService(data: any): UsefulService {
  return {
    id: String(data?.id ?? ''),
    kind: typeof data?.kind === 'string' ? data.kind : 'LINK',
    title: typeof data?.title === 'string' ? data.title : '',
    description: typeof data?.description === 'string' ? data.description : (data?.description ?? null),
    url: typeof data?.url === 'string' ? data.url : (data?.url ?? null),
    endpoint: typeof data?.endpoint === 'string' ? data.endpoint : (data?.endpoint ?? null),
    category: typeof data?.category === 'string' ? data.category : '',
    icon: typeof data?.icon === 'string' ? data.icon : (data?.icon ?? null),
    sortOrder: Number.isFinite(Number(data?.sortOrder)) ? Number(data.sortOrder) : 0,
    isActive: data?.isActive === true,
    docsUrl: typeof data?.docsUrl === 'string' ? data.docsUrl : (data?.docsUrl ?? null),
    usageCount: Number.isFinite(Number(data?.usageCount)) ? Number(data.usageCount) : 0,
    createdAt: typeof data?.createdAt === 'string' ? data.createdAt : '',
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : '',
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
  return data.map((c: any) => ({ key: String(c?.key ?? ''), label: String(c?.label ?? c?.key ?? '') }));
}

export async function trackServiceUse(id: string): Promise<void> {
  try {
    await api.post(`/services/${encodeURIComponent(id)}/use`);
  } catch {
    // ignore usage tracking failures
  }
}