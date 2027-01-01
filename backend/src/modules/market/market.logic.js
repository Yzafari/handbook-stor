import { normalizePersian } from '../../utils/persian-text.js';

export const PUBLIC_STORE_WHERE = {
  status: 'APPROVED',
  financialStatus: { notIn: ['SUSPENDED', 'CLOSED'] },
};

export function publicListingWhere(extra = {}) {
  const { store, product, ...rest } = extra;

  return {
    ...rest,
    status: 'ACTIVE',
    store: { ...(store || {}), ...PUBLIC_STORE_WHERE },
    product: { ...(product || {}), isActive: true },
  };
}

export const VISIBLE_LISTING_STATUSES = ['ACTIVE', 'UNAVAILABLE'];

export function visibleListingWhere(extra = {}) {
  const { store, product, ...rest } = extra;

  return {
    ...rest,
    store: { ...(store || {}), ...PUBLIC_STORE_WHERE },
    product: { ...(product || {}), isActive: true },
    status: { in: VISIBLE_LISTING_STATUSES },
  };
}

export function serializePrice(listing) {
  const currency = listing.currency ?? 'IRR';

  if (listing.priceVerified === true && listing.price !== null && listing.price !== undefined) {
    return {
      amount: String(listing.price),
      currency,
      verified: true,
    };
  }

  return {
    amount: null,
    currency,
    verified: false,
    label: 'استعلام قیمت',
  };
}

export function parsePagination(query) {
  const parsedPage = Number.parseInt(query.page, 10);
  const parsedLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const limit = Math.min(50, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 20));

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function buildListingExtra({ storeId, province, minPrice, maxPrice, inStock } = {}) {
  const extra = {};

  if (storeId !== undefined && storeId !== null) {
    extra.storeId = storeId;
  }

  if (province !== undefined && province !== null && province !== '') {
    extra.store = { province };
  }

  const price = {};
  if (Number.isFinite(minPrice) && minPrice >= 0) {
    price.gte = minPrice;
  }
  if (Number.isFinite(maxPrice) && maxPrice >= 0) {
    price.lte = maxPrice;
  }
  if (Object.keys(price).length > 0) {
    extra.price = price;
    extra.priceVerified = true;
  }

  if (inStock) {
    extra.availability = 'IN_STOCK';
    extra.inventoryQuantity = { gt: 0 };
  }

  return extra;
}

export function buildProductFilter({ q, categoryIds, brand, manufacturerId, discountMin, isFeatured, isPromoted, storeName } = {}) {
  const where = { isActive: true };

  if (categoryIds !== undefined) {
    where.categoryId = { in: categoryIds };
  }

  if (brand !== undefined && brand !== null && brand !== '') {
    where.brand = { equals: normalizePersian(String(brand).trim()), mode: 'insensitive' };
  }

  if (manufacturerId !== undefined && manufacturerId !== null) {
    where.manufacturerId = manufacturerId;
  }

  if (discountMin !== undefined && discountMin !== null) {
    where.discountPercent = { gte: discountMin };
  }

  if (isFeatured !== undefined) {
    where.isFeatured = isFeatured;
  }

  if (isPromoted !== undefined) {
    where.isPromoted = isPromoted;
  }

  if (storeName !== undefined && storeName !== '') {
    where.listings = {
      some: {
        store: {
          name: { contains: normalizePersian(String(storeName).trim()), mode: 'insensitive' } },
        },
    };
  }

  const search = typeof q === 'string'
    ? normalizePersian(q.trim().slice(0, 120))
    : '';

  if (search) {
    const contains = (value) => ({ contains: search, mode: 'insensitive' });

    where.OR = [
      { name: contains(search) },
      { code: contains(search) },
      { brand: contains(search) },
      { description: contains(search) },
      { manufacturer: { name: contains(search) } },
      { listings: { some: { store: { name: contains(search) } } } },
      { listings: { some: { store: { code: contains(search) } } } },
    ];
  }

  return where;
}

export function buildProductWhere(filters, listingExtra = {}) {
  const needsSellable = ['price', 'priceVerified', 'availability', 'inventoryQuantity']
    .some((key) => Object.prototype.hasOwnProperty.call(listingExtra, key));
  const hasListingFilter = needsSellable
    || Object.keys(listingExtra).length > 0
    || Boolean(filters?.storeName);

  const base = { ...buildProductFilter(filters) };

  if (hasListingFilter) {
    base.listings = {
      some: needsSellable
        ? publicListingWhere(listingExtra)
        : visibleListingWhere(listingExtra),
    };
  }

  return base;
}

export const PRODUCT_AVAILABLE_FIRST = { hasAvailable: 'desc' };

export const PRODUCT_SORTS = ['newest', 'cheapest', 'expensive', 'mostViewed', 'mostSellers', 'discount'];

export function normalizeSort(value) {
  return PRODUCT_SORTS.includes(value) ? value : 'newest';
}
