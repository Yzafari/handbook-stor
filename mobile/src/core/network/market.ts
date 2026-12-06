import { api } from './api';

export type MarketPrice = {
  amount: string | null;
  currency: string;
  verified: boolean;
  label?: string;
};

export type MarketStoreRef = {
  id: string;
  code: string;
  name: string;
  province: string | null;
  city: string | null;
};

export type MarketProductCard = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  brand: string | null;
  manufacturer: { id: string; name: string } | null;
  category: { id: string; name: string };
  image: string | null;
  images: string[];
  sellersCount: number;
  bestPrice: MarketPrice;
  cheapestStore: MarketStoreRef | null;
  availability: string | null;
  available: boolean;
};

export type MarketPage<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
};

export type MarketListing = {
  id: string;
  price: MarketPrice;
  minOrderQuantity: number;
  availability: string;
  inventoryQuantity: number;
  lastPriceUpdate: string | null;
  store: {
    id: string;
    code: string;
    name: string;
    address: string | null;
    province: string | null;
    city: string | null;
    logoUrl: string | null;
  };
};

export type MarketProductDetail = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  brand: string | null;
  specs: Record<string, unknown> | null;
  documents: unknown;
  images: string[];
  viewCount: number;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string };
  manufacturer: { id: string; name: string } | null;
  sellersCount: number;
  available: boolean;
};

export type MarketCategory = {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
};

export type MarketListParams = {
  q?: string;
  categoryId?: string;
  brand?: string;
  manufacturerId?: string;
  storeId?: string;
  province?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  sort?: 'newest' | 'cheapest' | 'expensive' | 'mostViewed' | 'mostSellers';
  page?: number;
  limit?: number;
};

export function formatMarketPrice(price: MarketPrice): string {
  if (!price.verified || price.amount === null) {
    return 'استعلام قیمت';
  }

  const formattedAmount = price.amount
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 1728));
  const currencyLabel = price.currency === 'IRT' ? ' تومان' : ' ریال';

  return `${formattedAmount}${currencyLabel}`;
}

export function formatMarketDate(iso: string | null): string {
  if (iso === null) return '';

  try {
    return new Date(iso).toLocaleDateString('fa-IR');
  } catch {
    return iso.slice(0, 10);
  }
}

export async function getMarketCategories(): Promise<MarketCategory[]> {
  const response = await api.get('/market/categories');
  return response.data?.data as MarketCategory[];
}

export async function listMarketProducts(
  params: MarketListParams = {}
): Promise<MarketPage<MarketProductCard>> {
  const endpoint = params.q?.trim() ? '/market/search' : '/market/products';
  const response = await api.get(endpoint, { params });
  const meta = response.data?.meta;

  return {
    items: response.data?.data as MarketProductCard[],
    page: meta?.page,
    limit: meta?.limit,
    total: meta?.total,
    hasMore: meta?.hasMore,
  };
}

export async function getFeaturedMarketProducts(
  limit = 8
): Promise<MarketProductCard[]> {
  const response = await api.get('/market/products/featured', {
    params: { limit },
  });
  return response.data?.data as MarketProductCard[];
}

export async function getMarketProduct(
  id: string
): Promise<MarketProductDetail> {
  const response = await api.get(
    `/market/products/${encodeURIComponent(id)}`
  );
  return response.data?.data as MarketProductDetail;
}

export async function getMarketProductListings(
  id: string
): Promise<MarketListing[]> {
  const response = await api.get(
    `/market/products/${encodeURIComponent(id)}/listings`
  );
  return response.data?.data as MarketListing[];
}

async function listPublicMarketItems(
  endpoint: '/market/auctions' | '/market/jobs',
  limit: number
): Promise<{ items: unknown[]; available: boolean }> {
  try {
    const response = await api.get(endpoint, { params: { limit } });
    return {
      items: response.data?.data as unknown[],
      available: true,
    };
  } catch (error: any) {
    if (error?.response?.status === 404) {
      return { items: [], available: false };
    }

    throw error;
  }
}

export async function listPublicAuctions(
  limit = 3
): Promise<{ items: unknown[]; available: boolean }> {
  return listPublicMarketItems('/market/auctions', limit);
}

export async function listPublicJobs(
  limit = 3
): Promise<{ items: unknown[]; available: boolean }> {
  return listPublicMarketItems('/market/jobs', limit);
}

export type StoreApplicationStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'RESTRICTED'
  | 'CLOSED';

export type StoreApplication = {
  id: string;
  code: string;
  name: string;
  managerName: string | null;
  description: string | null;
  licenseNumber: string | null;
  address: string | null;
  province: string | null;
  city: string | null;
  phone: string | null;
  status: StoreApplicationStatus;
  reviewNote: string | null;
  needsCorrection: boolean;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StoreApplicationInput = {
  name: string;
  managerName: string;
  phone: string;
  province: string;
  city: string;
  address: string;
  description?: string;
  licenseNumber?: string;
};

export async function getMyStoreApplications(): Promise<StoreApplication[]> {
  const response = await api.get('/market/store-applications/my');
  return response.data.data as StoreApplication[];
}

export async function submitStoreApplication(
  input: StoreApplicationInput
): Promise<StoreApplication> {
  const response = await api.post('/market/store-applications', input);
  return response.data.data as StoreApplication;
}

export async function updateStoreApplication(
  id: string,
  input: StoreApplicationInput
): Promise<StoreApplication> {
  const response = await api.put(
    `/market/store-applications/${encodeURIComponent(id)}`,
    input
  );
  return response.data.data as StoreApplication;
}

export function isStoreApplicationBlocking(
  apps: StoreApplication[]
): boolean {
  return apps.some((app) =>
    ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'RESTRICTED', 'SUSPENDED'].includes(
      app.status
    )
  );
}
