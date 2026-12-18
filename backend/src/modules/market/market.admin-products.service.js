import { AppError } from '../../utils/response.util.js';
import prisma from '../../config/database.js';

export async function toggleFeatured(productId, isFeatured, actor) {
  const product = await prisma.marketProduct.findUnique({ where: { id: productId } });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');

  const updated = await prisma.marketProduct.update({
    where: { id: productId },
    data: { isFeatured },
    select: { id: true, name: true, isFeatured: true, isPromoted: true },
  });

  await prisma.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'FEATURE_TOGGLE',
      entity: 'MarketProduct',
      entityId: productId,
      previousValue: { isFeatured: product.isFeatured },
      newValue: { isFeatured },
    },
  }).catch(() => {});

  return updated;
}

export async function togglePromoted(productId, isPromoted, actor) {
  const product = await prisma.marketProduct.findUnique({ where: { id: productId } });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');

  const updated = await prisma.marketProduct.update({
    where: { id: productId },
    data: { isPromoted },
    select: { id: true, name: true, isFeatured: true, isPromoted: true },
  });

  await prisma.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'PROMOTION_TOGGLE',
      entity: 'MarketProduct',
      entityId: productId,
      previousValue: { isPromoted: product.isPromoted },
      newValue: { isPromoted },
    },
  }).catch(() => {});

  return updated;
}

export async function listAdminProducts(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;
  const where = {};
  if (query.isFeatured === true) where.isFeatured = true;
  if (query.isFeatured === false) where.isFeatured = false;
  if (query.isPromoted === true) where.isPromoted = true;
  if (query.isPromoted === false) where.isPromoted = false;

  const [items, total] = await Promise.all([
    prisma.marketProduct.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        code: true,
        name: true,
        brand: true,
        isFeatured: true,
        isPromoted: true,
        createdAt: true,
        ownerStore: { select: { id: true, name: true, slug: true } },
        listings: { select: { price: true }, take: 1, orderBy: { price: 'asc' } },
      },
    }),
    prisma.marketProduct.count({ where }),
  ]);

  return {
    items: items.map((product) => ({
      ...product,
      price: product.listings?.[0]?.price ?? null,
    })),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}