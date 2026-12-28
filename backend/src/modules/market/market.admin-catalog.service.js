import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';

const productInclude = {
  category: { select: { id: true, name: true, slug: true } },
  manufacturer: { select: { id: true, name: true } },
  variants: { orderBy: { createdAt: 'asc' } },
  listings: {
    include: {
      store: { select: { id: true, code: true, name: true, status: true } },
      variant: { select: { id: true, modelCode: true, title: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
};

export async function getAdminProduct(id) {
  const product = await prisma.marketProduct.findUnique({ where: { id }, include: productInclude });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
  return product;
}

export async function createAdminProduct(payload = {}, actor = null) {
  const name = String(payload.name || '').trim();
  if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'نام کالا الزامی است.');

  const brand = payload.brand !== undefined ? String(payload.brand || '').trim() || null : null;
  const description = payload.description !== undefined ? String(payload.description || '').trim() || null : null;
  let categoryId = payload.categoryId ? String(payload.categoryId).trim() : null;
  if (categoryId) {
    const category = await prisma.marketCategory.findUnique({ where: { id: categoryId }, select: { id: true, isActive: true } });
    if (!category || category.isActive === false) throw new AppError(400, 'CATEGORY_NOT_FOUND', 'دسته‌بندی انتخاب‌شده معتبر نیست');
  } else {
    const fallback = await prisma.marketCategory.upsert({
      where: { slug: 'default' },
      update: {},
      create: { name: 'عمومی', slug: 'default', isActive: true },
    });
    categoryId = fallback.id;
  }

  const code = payload.code ? String(payload.code).trim() : `ADM-${Date.now()}`;
  const image = payload.image || null;

  const result = await prisma.$transaction(async (tx) => {
    const product = await tx.marketProduct.create({
      data: {
        code,
        name,
        brand,
        description,
        categoryId,
        imageUrl: image,
        images: image ? [image] : [],
        isActive: true,
        ownerStoreId: payload.storeId ? String(payload.storeId) : null,
      },
      select: { id: true },
    });

    const variant = await tx.marketProductVariant.create({
      data: {
        productId: product.id,
        modelCode: payload.modelCode ? String(payload.modelCode).trim() : 'DEFAULT',
        title: payload.modelTitle ? String(payload.modelTitle).trim() : name,
        specs: payload.specs || null,
      },
      select: { id: true },
    });

    if (payload.storeId && payload.price !== undefined && payload.price !== null) {
      const stock = Number(payload.stock ?? 0);
      await tx.marketListing.create({
        data: {
          productId: product.id,
          variantId: variant.id,
          storeId: String(payload.storeId),
          price: String(payload.price),
          currency: 'IRR',
          inventoryQuantity: Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0,
          minOrderQuantity: Number(payload.minOrderQuantity ?? 1) || 1,
          availability: stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
          priceVerified: true,
          lastPriceUpdate: new Date(),
          status: stock > 0 ? 'ACTIVE' : 'UNAVAILABLE',
        },
      });
    }

    return tx.marketProduct.findUnique({ where: { id: product.id }, include: productInclude });
  });

  await prisma.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'ADMIN_PRODUCT_CREATED',
      entity: 'MarketProduct',
      entityId: result.id,
      previousValue: null,
      newValue: { code: result.code, name: result.name },
    },
  }).catch(() => {});

  return result;
}

export async function updateAdminProduct(id, payload = {}, actor = null) {
  const existing = await prisma.marketProduct.findUnique({ where: { id }, select: { id: true, imageUrl: true } });
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');

  const data = {};
  if (payload.name !== undefined) data.name = String(payload.name || '').trim();
  if (payload.brand !== undefined) data.brand = String(payload.brand || '').trim() || null;
  if (payload.description !== undefined) data.description = String(payload.description || '').trim() || null;
  if (payload.categoryId !== undefined && payload.categoryId) {
    const category = await prisma.marketCategory.findUnique({ where: { id: String(payload.categoryId) }, select: { id: true, isActive: true } });
    if (!category || category.isActive === false) throw new AppError(400, 'CATEGORY_NOT_FOUND', 'دسته‌بندی انتخاب‌شده معتبر نیست');
    data.categoryId = String(payload.categoryId);
  }
  if (payload.image !== undefined) {
    data.imageUrl = payload.image || null;
    data.images = payload.image ? [payload.image] : [];
  }
  if (payload.code !== undefined) data.code = String(payload.code).trim();
  if (payload.isFeatured !== undefined) data.isFeatured = Boolean(payload.isFeatured);
  if (payload.isPromoted !== undefined) data.isPromoted = Boolean(payload.isPromoted);
  if (payload.isActive !== undefined) data.isActive = Boolean(payload.isActive);

  const updated = await prisma.marketProduct.update({ where: { id }, data, include: productInclude });
  await prisma.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'ADMIN_PRODUCT_UPDATED',
      entity: 'MarketProduct',
      entityId: id,
      previousValue: null,
      newValue: data,
    },
  }).catch(() => {});
  return updated;
}

export async function deleteAdminProduct(id, actor = null) {
  const existing = await prisma.marketProduct.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');

  await prisma.$transaction(async (tx) => {
    await tx.marketProduct.update({ where: { id }, data: { isActive: false } });
    await tx.marketListing.updateMany({ where: { productId: id }, data: { status: 'INACTIVE', availability: 'OUT_OF_STOCK' } });
  });

  await prisma.marketAuditLog.create({
    data: {
      actorId: actor?.id ?? null,
      actorRole: actor?.role ?? null,
      action: 'ADMIN_PRODUCT_DELETED',
      entity: 'MarketProduct',
      entityId: id,
      previousValue: { name: existing.name },
      newValue: { isActive: false },
    },
  }).catch(() => {});

  return { id, deleted: true };
}

export async function createAdminVariant(productId, payload = {}, actor = null) {
  const product = await prisma.marketProduct.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
  const modelCode = String(payload.modelCode || '').trim();
  if (!modelCode) throw new AppError(400, 'VALIDATION_ERROR', 'کد مدل الزامی است.');
  const duplicate = await prisma.marketProductVariant.findFirst({ where: { productId, modelCode } });
  if (duplicate) throw new AppError(409, 'DUPLICATE_MODEL_CODE', 'این کد مدل قبلاً در این محصول ثبت شده است.');
  const variant = await prisma.marketProductVariant.create({
    data: {
      productId,
      modelCode,
      title: payload.title ? String(payload.title).trim() : null,
      specs: payload.specs || null,
    },
  });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_VARIANT_CREATED', entity: 'MarketProductVariant', entityId: variant.id, previousValue: null, newValue: { productId, modelCode } },
  }).catch(() => {});
  return variant;
}

export async function updateAdminVariant(variantId, payload = {}, actor = null) {
  const existing = await prisma.marketProductVariant.findUnique({ where: { id: variantId } });
  if (!existing) throw new AppError(404, 'VARIANT_NOT_FOUND', 'مدل کالا یافت نشد');
  const data = {};
  if (payload.modelCode !== undefined) {
    const modelCode = String(payload.modelCode).trim();
    if (!modelCode) throw new AppError(400, 'VALIDATION_ERROR', 'کد مدل الزامی است.');
    const duplicate = await prisma.marketProductVariant.findFirst({ where: { productId: existing.productId, modelCode, id: { not: variantId } } });
    if (duplicate) throw new AppError(409, 'DUPLICATE_MODEL_CODE', 'این کد مدل قبلاً در این محصول ثبت شده است.');
    data.modelCode = modelCode;
  }
  if (payload.title !== undefined) data.title = String(payload.title || '').trim() || null;
  if (payload.specs !== undefined) data.specs = payload.specs || null;
  const updated = await prisma.marketProductVariant.update({ where: { id: variantId }, data });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_VARIANT_UPDATED', entity: 'MarketProductVariant', entityId: variantId, previousValue: null, newValue: data },
  }).catch(() => {});
  return updated;
}

export async function deleteAdminVariant(variantId, actor = null) {
  const existing = await prisma.marketProductVariant.findUnique({ where: { id: variantId }, select: { id: true } });
  if (!existing) throw new AppError(404, 'VARIANT_NOT_FOUND', 'مدل کالا یافت نشد');
  await prisma.$transaction(async (tx) => {
    await tx.marketListing.updateMany({ where: { variantId }, data: { variantId: null } });
    await tx.marketProductVariant.delete({ where: { id: variantId } });
  });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_VARIANT_DELETED', entity: 'MarketProductVariant', entityId: variantId, previousValue: null, newValue: { deleted: true } },
  }).catch(() => {});
  return { id: variantId, deleted: true };
}

export async function createAdminOffer(variantId, payload = {}, actor = null) {
  const variant = await prisma.marketProductVariant.findUnique({ where: { id: variantId }, select: { id: true, productId: true } });
  if (!variant) throw new AppError(404, 'VARIANT_NOT_FOUND', 'مدل کالا یافت نشد');
  const storeId = String(payload.storeId || '').trim();
  if (!storeId) throw new AppError(400, 'VALIDATION_ERROR', 'فروشگاه داخلی الزامی است.');
  if (payload.price === undefined || payload.price === null) throw new AppError(400, 'VALIDATION_ERROR', 'قیمت الزامی است.');
  const price = Number(payload.price);
  if (!Number.isInteger(price) || price <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'قیمت تومان باید عدد مثبت باشد.');
  const stock = Number(payload.stock ?? 0);
  if (!Number.isInteger(stock) || stock < 0) throw new AppError(400, 'VALIDATION_ERROR', 'موجودی نامعتبر است.');
  const store = await prisma.marketStore.findUnique({ where: { id: storeId }, select: { id: true, status: true } });
  if (!store || store.status !== 'APPROVED') throw new AppError(400, 'STORE_INVALID', 'فروشگاه داخلی معتبر نیست.');
  const offer = await prisma.marketListing.create({
    data: {
      productId: variant.productId,
      variantId: variant.id,
      storeId,
      price: String(price),
      currency: 'IRR',
      inventoryQuantity: Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0,
      minOrderQuantity: Number(payload.minOrderQuantity ?? 1) || 1,
      availability: stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      priceVerified: true,
      lastPriceUpdate: new Date(),
      status: payload.status || (stock > 0 ? 'ACTIVE' : 'UNAVAILABLE'),
      leadTimeDays: payload.leadTimeDays !== undefined ? Number(payload.leadTimeDays) : null,
    },
  });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_OFFER_CREATED', entity: 'MarketListing', entityId: offer.id, previousValue: null, newValue: { variantId, storeId, price: payload.price } },
  }).catch(() => {});
  return offer;
}

export async function updateAdminOffer(offerId, payload = {}, actor = null) {
  const existing = await prisma.marketListing.findUnique({ where: { id: offerId } });
  if (!existing) throw new AppError(404, 'OFFER_NOT_FOUND', 'پیشنهاد یافت نشد');
  const data = {};
  if (payload.storeId !== undefined) data.storeId = String(payload.storeId);
  if (payload.variantId !== undefined) data.variantId = payload.variantId ? String(payload.variantId) : null;
  if (payload.price !== undefined) {
    const price = Number(payload.price);
    if (!Number.isInteger(price) || price <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'قیمت تومان باید عدد مثبت باشد.');
    data.price = String(price);
    data.priceVerified = true;
    data.lastPriceUpdate = new Date();
  }
  if (payload.stock !== undefined) {
    const stock = Number(payload.stock);
    if (!Number.isInteger(stock) || stock < 0) throw new AppError(400, 'VALIDATION_ERROR', 'موجودی نامعتبر است.');
    data.inventoryQuantity = Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : existing.inventoryQuantity;
    data.availability = data.inventoryQuantity > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
    if (data.inventoryQuantity <= 0) data.status = 'UNAVAILABLE';
  }
  if (payload.minOrderQuantity !== undefined) data.minOrderQuantity = Number(payload.minOrderQuantity) || 1;
  if (payload.status !== undefined) data.status = String(payload.status);
  if (payload.leadTimeDays !== undefined) data.leadTimeDays = payload.leadTimeDays === null ? null : Number(payload.leadTimeDays);
  const updated = await prisma.marketListing.update({ where: { id: offerId }, data });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_OFFER_UPDATED', entity: 'MarketListing', entityId: offerId, previousValue: null, newValue: data },
  }).catch(() => {});
  return updated;
}

export async function deleteAdminOffer(offerId, actor = null) {
  const existing = await prisma.marketListing.findUnique({ where: { id: offerId }, select: { id: true } });
  if (!existing) throw new AppError(404, 'OFFER_NOT_FOUND', 'پیشنهاد یافت نشد');
  await prisma.marketListing.update({ where: { id: offerId }, data: { status: 'INACTIVE', availability: 'OUT_OF_STOCK', inventoryQuantity: 0 } });
  await prisma.marketAuditLog.create({
    data: { actorId: actor?.id ?? null, actorRole: actor?.role ?? null, action: 'ADMIN_OFFER_DELETED', entity: 'MarketListing', entityId: offerId, previousValue: null, newValue: { status: 'INACTIVE' } },
  }).catch(() => {});
  return { id: offerId, deleted: true };
}

export async function listInternalStores() {
  return prisma.marketStore.findMany({
    where: { status: 'APPROVED' },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true, status: true },
  });
}
