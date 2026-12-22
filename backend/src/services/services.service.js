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
  const item = await prisma.serviceItem.create({
    data: {
      kind: data.kind || 'LINK',
      title: data.title,
      description: data.description || null,
      url: data.url || null,
      endpoint: data.endpoint || null,
      category: data.category,
      icon: data.icon || null,
      sortOrder: Number.isFinite(data.sortOrder) ? data.sortOrder : 0,
      isActive: data.isActive !== false,
      docsUrl: data.docsUrl || null,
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
  const updated = await prisma.serviceItem.update({
    where: { id },
    data: {
      ...(data.kind ? { kind: data.kind } : {}),
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.url !== undefined ? { url: data.url } : {}),
      ...(data.endpoint !== undefined ? { endpoint: data.endpoint } : {}),
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.icon !== undefined ? { icon: data.icon } : {}),
      ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.docsUrl !== undefined ? { docsUrl: data.docsUrl } : {}),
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
