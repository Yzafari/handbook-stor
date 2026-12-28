import { api, getApiBaseUrl } from './api';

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
  isFeatured?: boolean;
  isPromoted?: boolean;
  sellersCount: number;
  bestPrice: MarketPrice;
  cheapestStore?: MarketStoreRef | null;
  minPriceToman?: number | null;
  maxPriceToman?: number | null;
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
  store?: {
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
  isFeatured?: boolean;
  isPromoted?: boolean;
  sort?: 'newest' | 'cheapest' | 'expensive' | 'mostViewed' | 'mostSellers' | 'discount' | 'brand';
  page?: number;
  limit?: number;
};

export const PLACEHOLDER_PRODUCT_IMAGE = '/photos/placeholder.png';

/** Resolves a stored product image path (e.g. "photos/mcb.png") to an absolute URL. */
export function resolveMarketImageUrl(image?: string | null): string {
  if (!image) {
    try {
      return `${getApiBaseUrl().replace(/\/api\/v\d+\/?$/i, '')}${PLACEHOLDER_PRODUCT_IMAGE}`;
    } catch {
      return PLACEHOLDER_PRODUCT_IMAGE;
    }
  }
  if (/^https?:\/\//i.test(image)) return image;
  const clean = image.replace(/^\/+/, '');
  const origin = getApiBaseUrl().replace(/\/api\/v\d+\/?$/i, '');
  const relative =
    clean.startsWith('uploads/') || clean.startsWith('photos/')
      ? clean
      : `photos/${clean}`;
  return `${origin}/${relative}`;
}

export function formatMarketPrice(price: MarketPrice): string {
  if (!price.verified || price.amount === null) {
    return 'استعلام قیمت';
  }

  const amount = Number(price.amount);
  if (!Number.isFinite(amount)) return 'استعلام قیمت';
  // Every price is shown in Toman. IRR amounts are converted (1 Toman = 10 Rial).
  const toman = price.currency === 'IRT' ? amount : Math.round(amount / 10);
  const formattedAmount = String(toman)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 1728));

  return `${formattedAmount} تومان`;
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
  const response = await api.get('/market/featured', {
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

export type ShopItemInput = {
  rowNumber?: number;
  name: string;
  brand?: string;
  code: string;
  price: number;
  stock?: number;
  category?: string;
  description?: string;
};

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
  rejectionReason?: string | null;
  needsCorrection: boolean;
  documents: Array<{ title: string; url: string }>;
  applicationItems?: ShopItemInput[] | null;
  applicationExcelName?: string | null;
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
  items?: ShopItemInput[];
  excelFileName?: string;
};

export type ShopExcelPreview = {
  fileName: string;
  items: ShopItemInput[];
  errors: string[];
  totalRows: number;
};

/** Returns the shop items excel template as base64 (authenticated). */
export async function getStoreApplicationTemplate(): Promise<{ fileName: string; base64: string }> {
  const response = await api.get('/market/store-applications/template');
  return response.data?.data as { fileName: string; base64: string };
}

/** Uploads a seller excel file and returns parsed items plus row-level errors. */
export async function parseShopExcel(asset: { uri: string; name: string; mimeType?: string | null }): Promise<ShopExcelPreview> {
  const formData = new FormData();
  formData.append('shop_excel', {
    uri: asset.uri,
    name: asset.name || 'shop-items.xlsx',
    type: asset.mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  } as unknown as Blob);

  // No manual Content-Type: the multipart boundary must come from the runtime.
  const response = await api.post('/market/store-applications/parse-excel', formData);
  return response.data?.data as ShopExcelPreview;
}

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

export type MarketCartItem = {
  id: string;
  listingId: string;
  quantity: number;
  listing: MarketListing;
  createdAt: string;
  updatedAt: string;
};

export type MarketCart = {
  id: string;
  name: string;
  isDefault: boolean;
  items: MarketCartItem[];
  createdAt: string;
  updatedAt: string;
};

export async function getMyCarts(): Promise<MarketCart[]> {
  const response = await api.get('/market/carts/my');
  return response.data.data as MarketCart[];
}

export async function getDefaultCart(): Promise<MarketCart> {
  const response = await api.get('/market/carts/default');
  return response.data.data as MarketCart;
}

export async function addToCart(
  cartId: string,
  listingId: string,
  quantity: number
): Promise<MarketCartItem> {
  const response = await api.post(
    `/market/carts/${encodeURIComponent(cartId)}/items`,
    { listingId, quantity }
  );
  return response.data.data as MarketCartItem;
}

export async function updateCartItem(
  cartId: string,
  itemId: string,
  quantity: number
): Promise<MarketCartItem> {
  const response = await api.put(
    `/market/carts/${encodeURIComponent(cartId)}/items/${encodeURIComponent(itemId)}`,
    { quantity }
  );
  return response.data.data as MarketCartItem;
}

export async function removeCartItem(
  cartId: string,
  itemId: string
): Promise<void> {
  await api.delete(
    `/market/carts/${encodeURIComponent(cartId)}/items/${encodeURIComponent(itemId)}`
  );
}

export type MarketOrderStatus = string;

export type MarketOrderScope = 'buyer' | 'seller';

export type MarketOrderItem = {
  id: string;
  listingId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: MarketPrice;
  totalPrice: MarketPrice;
};

export type MarketOrder = {
  id: string;
  code: string;
  status: MarketOrderStatus;
  note: string | null;
  items: MarketOrderItem[];
  store: { id: string; code: string; name: string } | null;
  total: MarketPrice;
  createdAt: string;
  updatedAt: string;
};

export type MarketPurchaseRequestInput = {
  cartId?: string;
  items?: { listingId: string; quantity: number }[];
  note?: string;
};

export type MarketTerms = {
  title: string;
  content: string;
  version: string | null;
  updatedAt: string | null;
};

export async function createPurchaseRequest(
  data: MarketPurchaseRequestInput
): Promise<MarketOrder> {
  const response = await api.post('/market/orders', data);
  return response.data.data as MarketOrder;
}

export async function getMyOrders(
  scope: MarketOrderScope
): Promise<MarketOrder[]> {
  const response = await api.get('/market/orders/my', {
    params: { scope },
  });
  return response.data.data as MarketOrder[];
}

export async function getMyOrder(id: string): Promise<MarketOrder> {
  const response = await api.get(
    `/market/orders/${encodeURIComponent(id)}`
  );
  return response.data.data as MarketOrder;
}

export async function cancelOrder(id: string): Promise<MarketOrder> {
  const response = await api.post(
    `/market/orders/${encodeURIComponent(id)}/cancel`
  );
  return response.data.data as MarketOrder;
}

export async function mockPayOrder(id: string): Promise<{ paymentReference: string; invoiceCode: string }> {
  const response = await api.post(
    `/market/orders/${encodeURIComponent(id)}/mock-pay`
  );
  return response.data.data as { paymentReference: string; invoiceCode: string };
}

export async function getOrderInvoice(id: string): Promise<any> {
  const response = await api.get(
    `/market/orders/${encodeURIComponent(id)}/invoice`
  );
  return response.data.data;
}

export async function getMarketTerms(): Promise<MarketTerms> {
  const response = await api.get('/market/terms');
  return response.data.data as MarketTerms;
}

export type MarketAuction = {
  id: string;
  title: string;
  endsAt: string;
  createdAt: string;
  isActive: boolean;
};

export type JobAdKind = 'JOB_SEEKER' | 'CREDENTIAL_RENT';

export type MarketJob = {
  id: string;
  kind?: JobAdKind | 'LEGACY';
  title?: string;
  organization?: string;
  location?: string;
  fullName?: string;
  age?: number;
  city?: string;
  education?: string;
  technicalCert?: string | null;
  workExperience?: string;
  minSalary?: string | null;
  minPrice?: string | null;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote?: string | null;
  createdAt: string;
  isActive?: boolean;
};

export type JobAdInput = {
  kind: JobAdKind;
  fullName: string;
  age: number;
  city: string;
  education: string;
  technicalCert?: string;
  workExperience: string;
  minSalary?: number;
  minPrice?: number;
  phone: string;
};

export async function listMarketAuctions(): Promise<MarketAuction[]> {
  const response = await api.get('/market/auctions');
  return response.data?.data as MarketAuction[];
}

export async function listMarketJobs(): Promise<MarketJob[]> {
  const response = await api.get('/market/jobs');
  return response.data?.data as MarketJob[];
}

/** The signed-in user's submitted ads with their review status (no phone). */
export async function listMyJobAds(): Promise<MarketJob[]> {
  const response = await api.get('/market/job-ads/mine');
  return response.data?.data as MarketJob[];
}

/** Submits a job-seeker or credential-rental ad. It is published after admin approval. */
export async function createJobAd(input: JobAdInput): Promise<{ id: string; status: string }> {
  const response = await api.post('/market/job-ads', input);
  return response.data?.data as { id: string; status: string };
}

export type MarketStoreDetail = {
  id: string;
  code: string;
  name: string;
  province: string | null;
  city: string | null;
  address: string | null;
  logoUrl: string | null;
  createdAt: string;
};

export async function getPublicStore(
  idOrCode: string
): Promise<MarketStoreDetail> {
  const response = await api.get(
    `/market/stores/${encodeURIComponent(idOrCode)}`
  );
  return response.data.data as MarketStoreDetail;
}
