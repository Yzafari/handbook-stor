import { randomUUID } from 'node:crypto';
import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { toPublicListing } from './market.service.js';
import { writeAudit } from './market.audit.js';

/**
 * deletedAt is added by the additive migration add_market_product_deleted_at.
 * Before that migration runs, soft delete still hides the product via isActive
 * and listing status, and deletedAt is neither read nor written.
 */
export function isSellerSoftDeleteEnabled() {
  return process.env.SELLER_PRODUCTS_SOFT_DELETE_ENABLED === 'true';
}

function sellerStoreWhere(userId) {
  return {
    status: 'APPROVED',
    OR: [
      { ownerUserId: userId },
      { members: { some: { userId } } },
    ],
  };
}

async function getSellerStore(userId, db = prisma) {
  const store = await db.marketStore.findFirst({
    where: sellerStoreWhere(userId),
    orderBy: { createdAt: 'asc' },
    select: { id: true, code: true, name: true },
  });
  if (!store) {
    throw new AppError(403, 'NOT_A_SELLER', 'برای حساب شما فروشگاه تأییدشده‌ای ثبت نشده است');
  }
  return store;
}

export function toBooleanFlag(value) {
  return value === true || value === 'true';
}

/**
 * Default listing: only active (non-deleted, isActive) products.
 * ?includeDeleted=true returns every product of the store, including deleted ones.
 */
export function sellerProductWhere(storeId, { includeDeleted = false, q, status } = {}) {
  const where = { storeId };

  if (!includeDeleted) {
    where.product = isSellerSoftDeleteEnabled()
      ? { deletedAt: null, isActive: true }
      : { isActive: true };
  } else {
    where.product = {};
  }

  if (status) where.status = status;

  if (typeof q === 'string' && q.trim()) {
    const term = q.trim().slice(0, 120);
    where.product = {
      ...where.product,
      OR: [
        { name: { contains: term, mode: 'insensitive' } },
        { code: { contains: term, mode: 'insensitive' } },
      ],
    };
  }

  return where;
}

function productSelect() {
  return {
    id: true,
    code: true,
    name: true,
    description: true,
    images: true,
    brand: true,
    categoryId: true,
    ownerStoreId: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
    ...(isSellerSoftDeleteEnabled() ? { deletedAt: true } : {}),
    category: { select: { id: true, name: true } },
  };
}

function listingInclude() {
  return {
    product: { select: productSelect() },
    store: { select: { id: true, code: true, name: true } },
    priceHistory: {
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, oldPrice: true, newPrice: true, source: true, createdAt: true },
    },
  };
}

export function toSellerProduct(listing) {
  const publicListing = toPublicListing(listing);
  return {
    ...publicListing,
    id: listing.id,
    listingId: listing.id,
    productId: listing.productId ?? listing.product?.id ?? null,
    code: listing.product?.code ?? null,
    name: listing.product?.name ?? null,
    description: listing.product?.description ?? null,
    images: listing.product?.images ?? [],
    brand: listing.product?.brand ?? null,
    category: listing.product?.category ?? null,
    categoryId: listing.product?.categoryId ?? null,
    ownerStoreId: listing.product?.ownerStoreId ?? null,
    storeId: listing.storeId ?? listing.store?.id ?? null,
    status: listing.status,
    isActive: listing.product?.isActive ?? true,
    deletedAt: listing.product?.deletedAt ?? null,
    cost: listing.price === null || listing.price === undefined ? null : String(listing.price),
    priceAmount: listing.price === null || listing.price === undefined ? null : String(listing.price),
    importHistory: (listing.priceHistory ?? []).map((entry) => ({
      id: entry.id,
      oldPrice: entry.oldPrice === null || entry.oldPrice === undefined ? null : String(entry.oldPrice),
      newPrice: entry.newPrice === null || entry.newPrice === undefined ? null : String(entry.newPrice),
      source: entry.source,
      createdAt: entry.createdAt,
    })),
    createdAt: listing.createdAt ?? null,
    updatedAt: listing.updatedAt ?? null,
  };
}

function generateProductCode() {
  return `SEL-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
}

function normalizePrice(value) {
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : String(value);
}

async function ensureCategory(categoryId, db = prisma) {
  const category = await db.marketCategory.findUnique({
    where: { id: categoryId },
    select: { id: true, isActive: true },
  });
  if (!category || category.isActive === false) {
    throw new AppError(400, 'CATEGORY_NOT_FOUND', 'دسته‌بندی انتخاب‌شده معتبر نیست');
  }
  return category;
}

function parsePagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export async function listSellerProducts(userId, query = {}) {
  const store = await getSellerStore(userId);
  const { page, limit, skip } = parsePagination(query);
  const where = sellerProductWhere(store.id, {
    includeDeleted: toBooleanFlag(query.includeDeleted),
    q: query.q,
    status: query.status,
  });

  const [listings, total] = await Promise.all([
    prisma.marketListing.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit,
      include: listingInclude(),
    }),
    prisma.marketListing.count({ where }),
  ]);

  return {
    items: listings.map(toSellerProduct),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  };
}

export async function getSellerProduct(userId, listingId) {
  const store = await getSellerStore(userId);
  const listing = await prisma.marketListing.findFirst({
    where: { id: listingId, storeId: store.id },
    include: listingInclude(),
  });
  if (!listing) {
    throw new AppError(404, 'SELLER_PRODUCT_NOT_FOUND', 'محصول فروشنده یافت نشد');
  }
  return toSellerProduct(listing);
}

export async function createSellerProduct(userId, payload = {}) {
  const store = await getSellerStore(userId);
  await ensureCategory(payload.categoryId);

  const price = normalizePrice(payload.price);
  const listingStatus = payload.availability === 'OUT_OF_STOCK' ? 'UNAVAILABLE' : 'ACTIVE';

  const listing = await prisma.$transaction(async (tx) => {
    const product = await tx.marketProduct.create({
      data: {
        code: generateProductCode(),
        name: payload.name,
        description: payload.description || null,
        categoryId: payload.categoryId,
        brand: payload.brand || null,
        images: Array.isArray(payload.images) ? payload.images : [],
        isActive: true,
        ownerStoreId: store.id,
      },
      select: { id: true, code: true },
    });

    const createdListing = await tx.marketListing.create({
      data: {
        productId: product.id,
        storeId: store.id,
        price,
        currency: payload.currency ?? 'IRR',
        inventoryQuantity: payload.inventoryQuantity ?? 0,
        minOrderQuantity: payload.minOrderQuantity ?? 1,
        availability: payload.availability,
        priceVerified: true,
        lastPriceUpdate: new Date(),
        status: listingStatus,
      },
      select: { id: true },
    });

    if (price !== null && price !== undefined) {
      await tx.marketPriceHistory.create({
        data: {
          listingId: createdListing.id,
          oldPrice: null,
          newPrice: price,
          source: 'SELLER_PRODUCT',
          actorId: userId,
        },
      });
    }

    await writeAudit(tx, {
      actor: { id: userId },
      action: 'SELLER_PRODUCT_CREATED',
      entity: 'MARKET_LISTING',
      entityId: createdListing.id,
      previous: null,
      next: { productId: product.id, code: product.code, name: payload.name, price, availability: payload.availability },
    });

    return tx.marketListing.findUnique({
      where: { id: createdListing.id },
      include: listingInclude(),
    });
  });

  return toSellerProduct(listing);
}

export async function updateSellerProduct(userId, listingId, payload = {}) {
  const store = await getSellerStore(userId);
  const existing = await prisma.marketListing.findFirst({
    where: { id: listingId, storeId: store.id },
    include: {
      product: { select: { id: true, ownerStoreId: true, name: true } },
    },
  });
  if (!existing) {
    throw new AppError(404, 'SELLER_PRODUCT_NOT_FOUND', 'محصول فروشنده یافت نشد');
  }

  if (payload.categoryId !== undefined) {
    await ensureCategory(payload.categoryId);
  }

  const listingData = {};
  const productData = {};

  if (payload.name !== undefined) productData.name = payload.name;
  if (payload.description !== undefined) productData.description = payload.description || null;
  if (payload.categoryId !== undefined) productData.categoryId = payload.categoryId;
  if (payload.brand !== undefined) productData.brand = payload.brand || null;
  if (payload.images !== undefined) productData.images = payload.images;

  if (payload.price !== undefined) {
    listingData.price = normalizePrice(payload.price);
    listingData.priceVerified = true;
    listingData.lastPriceUpdate = new Date();
  }
  if (payload.currency !== undefined) listingData.currency = payload.currency;
  if (payload.inventoryQuantity !== undefined) listingData.inventoryQuantity = payload.inventoryQuantity;
  if (payload.minOrderQuantity !== undefined) listingData.minOrderQuantity = payload.minOrderQuantity;
  if (payload.availability !== undefined) {
    listingData.availability = payload.availability;
    listingData.status = payload.availability === 'OUT_OF_STOCK' ? 'UNAVAILABLE' : 'ACTIVE';
  }

  const canEditProduct = !existing.product.ownerStoreId || existing.product.ownerStoreId === store.id;

  const updated = await prisma.$transaction(async (tx) => {
    if (canEditProduct && Object.keys(productData).length > 0) {
      if (!existing.product.ownerStoreId) productData.ownerStoreId = store.id;
      await tx.marketProduct.update({
        where: { id: existing.product.id },
        data: productData,
        select: { id: true },
      });
    }

    if (Object.keys(listingData).length > 0) {
      await tx.marketListing.update({
        where: { id: existing.id },
        data: listingData,
        select: { id: true },
      });
    }

    if (listingData.price !== undefined) {
      await tx.marketPriceHistory.create({
        data: {
          listingId: existing.id,
          oldPrice: existing.price,
          newPrice: listingData.price,
          source: 'SELLER_PRODUCT',
          actorId: userId,
        },
      });
    }

    await writeAudit(tx, {
      actor: { id: userId },
      action: 'SELLER_PRODUCT_UPDATED',
      entity: 'MARKET_LISTING',
      entityId: existing.id,
      previous: { price: existing.price, availability: existing.availability, inventoryQuantity: existing.inventoryQuantity },
      next: { ...listingData, ...(canEditProduct ? productData : {}) },
    });

    return tx.marketListing.findUnique({
      where: { id: existing.id },
      include: listingInclude(),
    });
  });

  return toSellerProduct(updated);
}

export async function deleteSellerProduct(userId, listingId) {
  const store = await getSellerStore(userId);
  const existing = await prisma.marketListing.findFirst({
    where: { id: listingId, storeId: store.id },
    include: {
      product: { select: { id: true, ownerStoreId: true, name: true, isActive: true } },
    },
  });
  if (!existing) {
    throw new AppError(404, 'SELLER_PRODUCT_NOT_FOUND', 'محصول فروشنده یافت نشد');
  }
  if (existing.product.ownerStoreId && existing.product.ownerStoreId !== store.id) {
    throw new AppError(403, 'FORBIDDEN', 'این محصول متعلق به فروشگاه دیگری است و حذف آن مجاز نیست');
  }

  const soft = isSellerSoftDeleteEnabled();
  const deletedAt = soft ? new Date() : null;

  const result = await prisma.$transaction(async (tx) => {
    await tx.marketProduct.update({
      where: { id: existing.product.id },
      data: {
        isActive: false,
        ...(soft ? { deletedAt } : {}),
      },
      select: { id: true },
    });

    await tx.marketListing.update({
      where: { id: existing.id },
      data: { status: 'INACTIVE' },
      select: { id: true },
    });

    await writeAudit(tx, {
      actor: { id: userId },
      action: 'SELLER_PRODUCT_DELETED',
      entity: 'MARKET_LISTING',
      entityId: existing.id,
      previous: { productId: existing.product.id, name: existing.product.name, isActive: existing.product.isActive },
      next: { isActive: false, deletedAt },
    });

    return { id: existing.id, productId: existing.product.id, deletedAt, isActive: false, status: 'INACTIVE' };
  });

  return result;
}
