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
    phone: string | null;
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

void api;
