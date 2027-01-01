import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { normalizePersian } from '../../utils/persian-text.js';
import {
  publicListingWhere,
  PUBLIC_STORE_WHERE,
  serializePrice,
  parsePagination,
  buildListingExtra,
  buildProductFilter,
  buildProductWhere,
  normalizeSort,
  PRODUCT_AVAILABLE_FIRST,
} from './market.logic.js';

const categorySelect = {
  id: true,
  name: true,
  parentId: true,
  sortOrder: true,
};

const storeSelect = {
  id: true,
  code: true,
  name: true,
  province: true,
  city: true,
};
// Internal only. Public responses must never expose store identity.


export function listingSelect(listingExtra = {}) {
  return {
    id: true,
    price: true,
    currency: true,
    priceVerified: true,
    lastPriceUpdate: true,
    availability: true,
    inventoryQuantity: true,
    minOrderQuantity: true,
    variantId: true,
    store: { select: storeSelect },
  };
}

export function productCardSelect(listingExtra = {}) {
  const visibleListings = publicListingWhere(listingExtra);

  return {
    id: true,
    code: true,
    name: true,
    description: true,
    brand: true,
    images: true,
    viewCount: true,
    createdAt: true,
    discountPercent: true,
    isFeatured: true,
    isPromoted: true,
        category: { select: { id: true, name: true } },
    manufacturer: { select: { id: true, name: true } },
    variants: { select: { id: true, modelCode: true, title: true, specs: true } },
    listings: {
      where: visibleListings,
      orderBy: [{ price: { sort: 'asc', nulls: 'last' } }],
      take: 20,
      select: listingSelect(listingExtra),
    },
    _count: {
      select: {
        listings: { where: visibleListings },
      },
    },
  };
}

export function toPublicListing(listing) {
  return {
    id: listing.id,
    price: serializePrice(listing),
    lastPriceUpdate: listing.lastPriceUpdate,
    availability: listing.availability,
    inventoryQuantity: listing.inventoryQuantity,
    minOrderQuantity: listing.minOrderQuantity,
  };
}

export function toCard(product) {
  const listings = product.listings ?? [];
  const firstListing = listings[0] ?? null;
  const availableListing = listings.find(listing => listing.availability === 'IN_STOCK') ?? null;
  const sellersCount = product._count?.listings ?? listings.length;

  const variantSource = Array.isArray(product.variants) ? product.variants : [];
  const variantMap = new Map();
  for (const v of variantSource) {
    variantMap.set(v.id, {
      id: v.id,
      modelCode: v.modelCode,
      title: v.title || v.modelCode,
      specs: v.specs || null,
      offers: [],
    });
  }
  if (variantMap.size === 0) {
    variantMap.set(`default-${product.id}`, {
      id: `default-${product.id}`,
      modelCode: 'DEFAULT',
      title: product.name,
      specs: product.specs || null,
      offers: [],
    });
  }
  const defaultVariantId = variantMap.keys().next().value;
  for (const listing of listings) {
    const vid = listing.variantId && variantMap.has(listing.variantId) ? listing.variantId : defaultVariantId;
    const variant = variantMap.get(vid);
    if (variant) variant.offers.push(listing);
  }
  const variants = [...variantMap.values()].map((variant) => {
    const prices = variant.offers.map((offer) => serializePrice(offer)).filter((p) => p.amount !== null).map((p) => Number(p.amount));
    return {
      id: variant.id,
      modelCode: variant.modelCode,
      title: variant.title,
      specs: variant.specs,
      minPriceToman: prices.length ? Math.min(...prices) : null,
      maxPriceToman: prices.length ? Math.max(...prices) : null,
      offerCount: variant.offers.length,
      stockTotal: variant.offers.reduce((sum, offer) => sum + (offer.inventoryQuantity || 0), 0),
      inStock: variant.offers.some((offer) => offer.availability === 'IN_STOCK'),
      offers: variant.offers.map((offer) => toPublicListing(offer)),
    };
  });
  const allPrices = variants.flatMap((variant) => [variant.minPriceToman, variant.maxPriceToman].filter((n) => typeof n === 'number'));

  return {
    id: product.id,
    code: product.code,
    name: product.name,
    description: typeof product.description === 'string'
      ? product.description.slice(0, 160)
      : product.description,
        brand: product.brand,
    isFeatured: Boolean(product.isFeatured),
    isPromoted: Boolean(product.isPromoted),
    image: Array.isArray(product.images) ? product.images[0] ?? null : null,
    images: Array.isArray(product.images) ? product.images.slice(0, 2) : [],
    viewCount: product.viewCount,
    createdAt: product.createdAt,
    category: product.category,
    manufacturer: product.manufacturer,
    sellersCount,
    available: sellersCount > 0,
    bestPrice: firstListing ? serializePrice(firstListing) : null,
    minPriceToman: allPrices.length ? Math.min(...allPrices) : null,
    maxPriceToman: allPrices.length ? Math.max(...allPrices) : null,
    variants,
    availability: availableListing
      ? 'IN_STOCK'
      : firstListing?.availability ?? null,
  };
}

export async function listCategories() {
  return prisma.marketCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: categorySelect,
  });
}

export async function resolveCategoryIds(categoryId) {
  if (!categoryId) return [];

  const ids = [categoryId];
  let parents = [categoryId];

  for (let depth = 0; depth < 4 && parents.length > 0; depth += 1) {
    const children = await prisma.marketCategory.findMany({
      where: { isActive: true, parentId: { in: parents } },
      select: { id: true },
    });
    parents = children.map(category => category.id);
    ids.push(...parents);
  }

  return [...new Set(ids)];
}

export async function listProducts(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const listingExtra = buildListingExtra(query);
  const categoryIds = query.categoryId
    ? await resolveCategoryIds(query.categoryId)
    : undefined;
  const filters = {
    q: query.q,
    categoryIds,
    brand: query.brand,
    manufacturerId: query.manufacturerId,
    discountMin: query.discountMin,
    isFeatured: query.isFeatured,
    isPromoted: query.isPromoted,
    storeName: query.storeName,
  };
  const where = buildProductWhere(filters, listingExtra);
  const rawSort = query.sort;
  const sort = normalizeSort(rawSort);

  if (sort === 'cheapest' || sort === 'expensive') {
    const direction = sort === 'cheapest' ? 'asc' : 'desc';
    const grouped = await prisma.marketListing.groupBy({
      by: ['productId'],
      where: publicListingWhere({
        ...listingExtra,
        price: { not: null },
        product: buildProductFilter(filters),
      }),
      _min: { price: true },
      orderBy: { _min: { price: direction } },
    });

    const pricedIds = grouped.map(item => item.productId);
    const pricedSet = new Set(pricedIds);

    const unpriced = await prisma.marketProduct.findMany({
      where: { ...where, id: { notIn: pricedIds.length ? pricedIds : ['__none__'] } },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    const unpricedIds = unpriced.map(p => p.id);

    const orderedIds = sort === 'cheapest'
      ? [...pricedIds, ...unpricedIds]
      : [...pricedIds, ...unpricedIds];

    const pageIds = orderedIds.slice(skip, skip + limit);
    const [products, total] = await Promise.all([
      pageIds.length
        ? prisma.marketProduct.findMany({
          where: { ...where, id: { in: pageIds } },
          select: productCardSelect(listingExtra),
        })
        : [],
      prisma.marketProduct.count({ where }),
    ]);
    const byId = new Map(products.map(product => [product.id, product]));

    return {
      items: pageIds.map(id => byId.get(id)).filter(Boolean).map(toCard),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  const orderBy = [
    ...(rawSort === undefined ? [{ isPromoted: 'desc' }, { isFeatured: 'desc' }] : []),
    PRODUCT_AVAILABLE_FIRST,
    {
      newest: { createdAt: 'desc' },
      mostViewed: { viewCount: 'desc' },
      mostSellers: { listings: { _count: 'desc' } },
      discount: { discountPercent: 'desc' },
    }[sort] ?? { createdAt: 'desc' },
  ];

  const [products, total] = await Promise.all([
    prisma.marketProduct.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      select: productCardSelect(listingExtra),
    }),
    prisma.marketProduct.count({ where }),
  ]);

  return {
    items: products.map(toCard),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getProduct(id) {
  const product = await prisma.marketProduct.findFirst({
    where: { id, ...buildProductWhere({}) },
    select: productCardSelect(),
  });

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
  }

  prisma.marketProduct.update({
    where: { id },
    data: { viewCount: { increment: 1 } },
    select: { id: true },
  }).catch(() => {});

  const available = (await prisma.marketListing.count({
    where: publicListingWhere({ productId: id }),
  })) > 0;

  return { ...toCard(product), available };
}

export async function getProductListings(id) {
  const product = await prisma.marketProduct.findFirst({
    where: { id, ...buildProductWhere({}) },
    select: { id: true },
  });

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
  }

  const listings = await prisma.marketListing.findMany({
    where: publicListingWhere({ productId: id }),
    orderBy: [{ price: { sort: 'asc', nulls: 'last' } }],
    select: listingSelect(),
  });

  return listings.map(toPublicListing);
}

export async function getFeatured(limit = 8, max = 10) {
  const take = Math.min(Math.max(1, Number(limit) || 8), max);
  const products = await prisma.marketProduct.findMany({
    where: buildProductFilter({ isFeatured: true }),
    orderBy: [{ createdAt: 'desc' }],
    take,
    select: productCardSelect(),
  });

    return products.map((product) => {
    const card = toCard(product);
    const listing = product.listings?.[0] ?? null;
    const priceAmount = listing?.price != null ? Number(listing.price) : null;
    const discountPercent = product.discountPercent != null ? Number(product.discountPercent) : 0;
    const finalPrice = priceAmount == null
      ? null
      : Number((priceAmount * (100 - discountPercent) / 100).toFixed(2));

    return {
      ...card,
      id: product.id,
      name: product.name,
      brand: product.brand,
      price: card.bestPrice,
      discountPercent: product.discountPercent,
      finalPrice,
      imageUrl: card.image,
      image: card.image,
    };
  });
}

export async function getPriceHistory(productId, days = 180) {
  const product = await prisma.marketProduct.findFirst({
    where: { id: productId, ...buildProductWhere({}) },
    select: { id: true },
  });

  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
  }

  const since = new Date();
  since.setDate(since.getDate() - Math.max(1, Number(days) || 180));

  return prisma.marketPriceHistory.findMany({
    where: {
      productId,
      createdAt: { gte: since },
      priceVerified: true,
      price: { not: null },
    },
    orderBy: { createdAt: 'asc' },
    select: {
      price: true,
      currency: true,
      createdAt: true,
    },
  }).then(rows => rows.map(row => ({
    price: serializePrice({ ...row, priceVerified: true }),
    createdAt: row.createdAt,
  })));
}

export async function listStores({ q, province, page: requestedPage, limit: requestedLimit } = {}) {
  const { page, limit, skip } = parsePagination({ page: requestedPage, limit: requestedLimit });
  const where = {
    ...PUBLIC_STORE_WHERE,
    ...(province ? { province } : {}),
        ...(typeof q === 'string' && normalizePersian(q).trim()
      ? (() => {
        const term = normalizePersian(q).slice(0, 120);
        return {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { code: { contains: term, mode: 'insensitive' } },
          ],
        };
      })()
      : {}),
  };

  const [stores, total] = await Promise.all([
    prisma.marketStore.findMany({
      where,
      orderBy: { name: 'asc' },
      skip,
      take: limit,
      select: storeSelect,
    }),
    prisma.marketStore.count({ where }),
  ]);

  return {
    items: stores,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getStore(idOrCode) {
  const store = await prisma.marketStore.findFirst({
    where: {
      OR: [{ id: idOrCode }, { code: idOrCode }],
      ...PUBLIC_STORE_WHERE,
    },
    select: {
      ...storeSelect,
      description: true,
      logo: true,
      website: true,
    },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  return store;
}

export async function getStoreBySlug(slug) {
  const store = await prisma.marketStore.findFirst({
    where: {
      slug,
      ...PUBLIC_STORE_WHERE,
    },
    select: {
      ...storeSelect,
      description: true,
      logo: true,
      website: true,
    },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  return store;
}
