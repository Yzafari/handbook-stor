import { randomUUID } from 'node:crypto';
import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';

export const SERVICE_CATEGORIES = [
  { key: 'government', label: 'خدمات دولت، هویت و حقوقی' },
  { key: 'tenders', label: 'مناقصات و معاملات' },
  { key: 'land', label: 'زمین، املاک و اسناد' },
  { key: 'postal', label: 'خدمات پستی' },
  { key: 'education', label: 'خدمات تحصیلی و دانشگاهی' },
  { key: 'vehicle', label: 'خدمات خودرو و راهور' },
  { key: 'identity', label: 'خدمات هویت و استعلام' },
];

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

const CATEGORY_ORDER = [{ sortOrder: 'asc' }, { createdAt: 'asc' }];

/**
 * Public tab list used by the web and mobile useful-links pages.
 * Falls back to the built-in tabs only when no category exists yet (for
 * example before the first migration or seed has run).
 */
export async function listPublicCategories() {
  try {
    const rows = await prisma.serviceCategory.findMany({
      orderBy: CATEGORY_ORDER,
      select: { key: true, label: true },
    });
    if (rows.length) return rows;
  } catch {
    // fall through to the built-in defaults
  }
  return SERVICE_CATEGORIES;
}

/** Seeds the built-in tabs only when the table is completely empty, so admin edits and deletions survive restarts. */
export async function ensureDefaultServiceCategories() {
  const count = await prisma.serviceCategory.count();
  if (count > 0) return 0;
  await prisma.serviceCategory.createMany({
    data: SERVICE_CATEGORIES.map((category, index) => ({
      key: category.key,
      label: category.label,
      sortOrder: index,
    })),
    skipDuplicates: true,
  });
  return SERVICE_CATEGORIES.length;
}

export async function listAllCategories() {
  const [rows, counts] = await Promise.all([
    prisma.serviceCategory.findMany({ orderBy: CATEGORY_ORDER }),
    prisma.serviceItem.groupBy({ by: ['category'], _count: { _all: true } }),
  ]);
  const countsByKey = new Map(counts.map((row) => [row.category, row._count?._all ?? 0]));
  return rows.map((row) => ({ ...row, itemCount: countsByKey.get(row.key) ?? 0 }));
}

export function buildCategoryKey(label) {
  const ascii = cleanText(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return ascii || `cat-${randomUUID().slice(0, 8)}`;
}

async function uniqueCategoryKey(label) {
  const base = buildCategoryKey(label);
  let key = base;
  let suffix = 2;
  while (await prisma.serviceCategory.findUnique({ where: { key } })) {
    key = `${base}-${suffix}`;
    suffix += 1;
  }
  return key;
}

export async function createServiceCategory({ data }) {
  const label = cleanText(data?.label);
  if (!label) throw new AppError(400, 'VALIDATION_ERROR', 'نام تب الزامی است.');

  const explicitKey = cleanText(data?.key);
  if (explicitKey && !/^[a-z0-9][a-z0-9-_]*$/.test(explicitKey)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'کلید دسته‌بندی فقط می‌تواند شامل حروف انگلیسی کوچک، عدد، خط تیره و زیرخط باشد.');
  }
  if (explicitKey) {
    const duplicate = await prisma.serviceCategory.findUnique({ where: { key: explicitKey } });
    if (duplicate) throw new AppError(409, 'SERVICE_CATEGORY_EXISTS', 'دسته‌بندی با این کلید از قبل وجود دارد.');
  }
  const key = explicitKey || (await uniqueCategoryKey(label));

  const sorted = await prisma.serviceCategory.aggregate({ _max: { sortOrder: true } });
  const nextOrder = (sorted?._max?.sortOrder ?? -1) + 1;
  const sortOrder = Number.isFinite(data?.sortOrder) ? data.sortOrder : nextOrder;

  return prisma.serviceCategory.create({ data: { key, label, sortOrder } });
}

export async function updateServiceCategory({ id, data }) {
  const existing = await prisma.serviceCategory.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'SERVICE_CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.');

  const patch = {};
  if (data?.label !== undefined) {
    const label = cleanText(data.label);
    if (!label) throw new AppError(400, 'VALIDATION_ERROR', 'نام تب الزامی است.');
    patch.label = label;
  }
  if (data?.sortOrder !== undefined && Number.isFinite(data.sortOrder)) {
    patch.sortOrder = data.sortOrder;
  }
  return prisma.serviceCategory.update({ where: { id }, data: patch });
}

export async function deleteServiceCategory({ id }) {
  const existing = await prisma.serviceCategory.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'SERVICE_CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.');

  const itemCount = await prisma.serviceItem.count({ where: { category: existing.key } });
  if (itemCount > 0) {
    throw new AppError(409, 'SERVICE_CATEGORY_IN_USE', 'این تب هنوز لینک دارد. اول لینک‌های آن را حذف یا به تب دیگری منتقل کنید.');
  }
  const total = await prisma.serviceCategory.count();
  if (total <= 1) {
    throw new AppError(409, 'SERVICE_CATEGORY_LAST', 'حداقل یک تب باید باقی بماند.');
  }
  await prisma.serviceCategory.delete({ where: { id } });
  return existing;
}

async function assertCategoryKey(category) {
  const key = cleanText(category);
  if (!key) throw new AppError(400, 'VALIDATION_ERROR', 'دسته‌بندی الزامی است.');
  const exists = await prisma.serviceCategory.findUnique({ where: { key } });
  if (!exists) throw new AppError(400, 'VALIDATION_ERROR', 'دسته‌بندی انتخاب‌شده معتبر نیست.');
  return key;
}

export async function listPublicServices({ category, search } = {}) {
  const where = { isActive: true };
  if (category) where.category = category;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }
  return prisma.serviceItem.findMany({
    where,
    orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { title: 'asc' }],
  });
}

export async function listAllServices({ category, status, search } = {}) {
  const where = {};
  if (category) where.category = category;
  if (status === 'active') where.isActive = true;
  if (status === 'inactive') where.isActive = false;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }
  return prisma.serviceItem.findMany({
    where,
    orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { title: 'asc' }],
    include: { audits: { orderBy: { createdAt: 'desc' }, take: 5 } },
  });
}

export async function getServiceById(id) {
  const item = await prisma.serviceItem.findUnique({
    where: { id },
    include: { audits: { orderBy: { createdAt: 'desc' }, take: 20 } },
  });
  if (!item) throw new AppError(404, 'SERVICE_NOT_FOUND', 'سرویس یافت نشد.');
  return item;
}

export async function createService({ data, actor }) {
  const title = cleanText(data.title);
  if (!title) throw new AppError(400, 'VALIDATION_ERROR', 'عنوان لینک الزامی است.');
  const category = await assertCategoryKey(data.category);

  const item = await prisma.serviceItem.create({
    data: {
      kind: data.kind || 'LINK',
      title,
      description: cleanText(data.description) || null,
      url: cleanText(data.url) || null,
      endpoint: cleanText(data.endpoint) || null,
      category,
      icon: cleanText(data.icon) || null,
      sortOrder: Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
      isActive: data.isActive !== false,
      docsUrl: cleanText(data.docsUrl) || null,
    },
  });
  await prisma.serviceItemAudit.create({
    data: {
      serviceItemId: item.id,
      actorId: actor?.id || null,
      action: 'CREATE',
      newValue: item,
    },
  });
  return item;
}

export async function updateService({ id, data, actor }) {
  const previous = await getServiceById(id);

  let title;
  if (data.title !== undefined) {
    title = cleanText(data.title);
    if (!title) throw new AppError(400, 'VALIDATION_ERROR', 'عنوان لینک الزامی است.');
  }
  const category = data.category !== undefined ? await assertCategoryKey(data.category) : undefined;

  const updated = await prisma.serviceItem.update({
    where: { id },
    data: {
      ...(data.kind ? { kind: data.kind } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(data.description !== undefined ? { description: cleanText(data.description) || null } : {}),
      ...(data.url !== undefined ? { url: cleanText(data.url) || null } : {}),
      ...(data.endpoint !== undefined ? { endpoint: cleanText(data.endpoint) || null } : {}),
      ...(category !== undefined ? { category } : {}),
      ...(data.icon !== undefined ? { icon: cleanText(data.icon) || null } : {}),
      ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.docsUrl !== undefined ? { docsUrl: cleanText(data.docsUrl) || null } : {}),
    },
  });
  await prisma.serviceItemAudit.create({
    data: {
      serviceItemId: id,
      actorId: actor?.id || null,
      action: 'UPDATE',
      previousValue: previous,
      newValue: updated,
      reason: data.reason || null,
    },
  });
  return updated;
}

export async function toggleService({ id, isActive, actor, reason }) {
  const previous = await getServiceById(id);
  const updated = await prisma.serviceItem.update({
    where: { id },
    data: { isActive },
  });
  await prisma.serviceItemAudit.create({
    data: {
      serviceItemId: id,
      actorId: actor?.id || null,
      action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
      previousValue: { isActive: previous.isActive },
      newValue: { isActive: updated.isActive },
      reason: reason || null,
    },
  });
  return updated;
}

export async function deleteService({ id, actor }) {
  const previous = await getServiceById(id);
  await prisma.serviceItem.delete({ where: { id } });
  return previous;
}


/**
 * Default useful links seeded into every deployment so the public section is
 * never empty on a fresh database. Existing rows are left untouched.
 */
export const DEFAULT_SERVICE_ITEMS = [
  ['government', 'دولت هوشمند', 'https://my.gov.ir'],
  ['government', 'ورود یکپارچه دولت هوشمند', 'https://sso.my.gov.ir'],
  ['government', 'ثبت احوال', 'https://sabteahval.ir'],
  ['government', 'سازمان امور مالیاتی', 'https://intamedia.ir'],
  ['government', 'تأمین اجتماعی', 'https://tamin.ir'],
  ['government', 'عدل ایران', 'https://adliran.ir'],
  ['government', 'پلیس فتا', 'https://cyberpolice.ir'],
  ['government', 'درگاه ملی مجوزها', 'https://mojavez.ir'],
  ['government', 'سازمان نظام مهندسی ساختمان', 'https://irceo.ir'],
  ['government', 'سامانه IMS نظام مهندسی', 'https://ims.irceo.ir'],
  ['government', 'راهداری ۱۴۱', 'https://141.ir'],
  ['tenders', 'سامانه تدارکات الکترونیکی دولت', 'https://setadiran.ir'],
  ['tenders', 'آریاتندر', 'https://ariatender.net'],
  ['tenders', 'ایسپکس', 'https://ispx.ir'],
  ['land', 'پنجره واحد مدیریت زمین', 'https://zamin.gov.ir'],
  ['land', 'سازمان ثبت اسناد و املاک کشور', 'https://ssaa.ir'],
  ['postal', 'پست من', 'https://my.post.ir'],
  ['postal', 'شرکت ملی پست', 'https://post.ir'],
  ['postal', 'سامانه GNAF', 'https://gnaf.post.ir'],
  ['education', 'سامانه سجاد', 'https://portal.saorg.ir'],
  ['education', 'سامانه تحصیلات تکمیلی', 'https://grad.saorg.ir'],
  ['education', 'استعلام وزارت علوم', 'https://estelam.msrt.ir'],
  ['vehicle', 'راهور ۱۲۰', 'https://rahvar120.ir'],
  ['identity', 'درگاه ملی اطلاعات هویتی', 'https://ncr.ir'],
];

/**
 * Inserts any default useful link that is missing from the database. Existing
 * rows are left untouched so admin edits survive.
 */
export async function incrementUsage(id) {
  return prisma.serviceItem.update({
    where: { id },
    data: { usageCount: { increment: 1 } },
  });
}

export async function ensureDefaultServices() {
  let created = 0;
  for (let i = 0; i < DEFAULT_SERVICE_ITEMS.length; i++) {
    const [category, title, url] = DEFAULT_SERVICE_ITEMS[i];
    const exists = await prisma.serviceItem.findFirst({ where: { title, url } });
    if (exists) continue;
    await prisma.serviceItem.create({
      data: { category, title, url, kind: 'LINK', sortOrder: i, isActive: true },
    });
    created++;
  }
  return created;
}
