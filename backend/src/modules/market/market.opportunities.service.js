import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

export async function listAuctions() {
  return prisma.marketAuction.findMany({
    where: { isActive: true },
    orderBy: { endsAt: 'asc' },
  });
}

const PUBLIC_JOB_AD_FIELDS = {
  id: true,
  kind: true,
  fullName: true,
  age: true,
  city: true,
  province: true,
  education: true,
  technicalCert: true,
  workExperience: true,
  description: true,
  minSalary: true,
  minPrice: true,
  createdAt: true,
  updatedAt: true,
};

const ADMIN_JOB_AD_FIELDS = {
  ...PUBLIC_JOB_AD_FIELDS,
  phone: true,
  status: true,
  reviewNote: true,
  reviewedById: true,
  reviewedAt: true,
  approvedBy: true,
  approvedAt: true,
  rejectedReason: true,
  adminEdited: true,
  adminEditNote: true,
  userId: true,
};

const MY_JOB_AD_FIELDS = {
  ...PUBLIC_JOB_AD_FIELDS,
  phone: true,
  status: true,
  reviewNote: true,
  reviewedAt: true,
  rejectedReason: true,
};

/**
 * Public job list: approved job ads (contact phone is never selected) plus
 * legacy active market jobs, newest first.
 */
export async function listJobs(query = {}) {
  const rawKind = query?.type ?? query?.kind ?? query?.ad_type ?? query?.adType;
  const kind = typeof rawKind === 'string' ? normalizeKind(rawKind) : '';
  const where = { status: 'APPROVED' };
  if (kind && ['JOB_SEEKER', 'CREDENTIAL_RENT'].includes(kind)) where.kind = kind;

  const [ads, legacy] = await Promise.all([
    prisma.marketJobAd.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: PUBLIC_JOB_AD_FIELDS,
    }),
    prisma.marketJob.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const legacyItems = legacy.map((job) => ({ ...job, kind: 'LEGACY' }));
  return [...ads, ...legacyItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function toAsciiDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-۹]/g, (digit) => String(digit.charCodeAt(0) - 1632));
}

function normalizePhone(value) {
  const digits = toAsciiDigits(value).replace(/[\s\-()]/g, '');
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^989\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  throw new AppError(400, 'VALIDATION_ERROR', 'شماره تماس معتبر وارد کنید');
}

function requireText(value, label, { min = 2, max = 200, optional = false } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (optional && text === '') return null;
  if (text.length < min) throw new AppError(400, 'VALIDATION_ERROR', `${label} را وارد کنید`);
  if (text.length > max) throw new AppError(400, 'VALIDATION_ERROR', `${label} بیش از حد مجاز است`);
  return text;
}

function requireAge(value) {
  const age = Number(toAsciiDigits(value));
  if (!Number.isInteger(age) || age < 15 || age > 85) {
    throw new AppError(400, 'VALIDATION_ERROR', 'سن باید عددی بین ۱۵ تا ۸۵ باشد');
  }
  return age;
}

function requireAmount(value, label) {
  const raw = toAsciiDigits(value).replace(/[, \s]/g, '');
  if (!/^\d+$/.test(raw)) throw new AppError(400, 'VALIDATION_ERROR', `${label} را به تومان و به عدد وارد کنید`);
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} معتبر نیست`);
  }
  return amount;
}

const JOB_AD_KINDS = ['JOB_SEEKER', 'CREDENTIAL_RENT'];

const AD_TYPE_MAP = {
  job_request: 'JOB_SEEKER',
  job: 'JOB_SEEKER',
  job_seeker: 'JOB_SEEKER',
  certificate_rental: 'CREDENTIAL_RENT',
  certificate: 'CREDENTIAL_RENT',
  credential_rent: 'CREDENTIAL_RENT',
  credential_rental: 'CREDENTIAL_RENT',
};

function normalizeKind(value) {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  return AD_TYPE_MAP[key] || value.trim().toUpperCase();
}

function normalizePayload(payload = {}) {
  const p = { ...payload };
  if (p.full_name !== undefined && p.fullName === undefined) p.fullName = p.full_name;
  if (p.name !== undefined && p.fullName === undefined) p.fullName = p.name;
  if (p.education_level !== undefined && p.education === undefined) p.education = p.education_level;
  if (p.technical_certificate !== undefined && p.technicalCert === undefined) p.technicalCert = p.technical_certificate;
  if (p.technical_cert !== undefined && p.technicalCert === undefined) p.technicalCert = p.technical_cert;
  if (p.work_experience !== undefined && p.workExperience === undefined) p.workExperience = p.work_experience;
  if (p.contact_phone !== undefined && p.phone === undefined) p.phone = p.contact_phone;
  if (p.min_salary !== undefined && p.minSalary === undefined) p.minSalary = p.min_salary;
  if (p.min_price !== undefined && p.minPrice === undefined) p.minPrice = p.min_price;
  if (p.min_salary_or_price !== undefined) {
    if (p.minSalary === undefined && p.minPrice === undefined) {
      // defer to kind handling; store in a temp field
      p.__amount = p.min_salary_or_price;
    }
  }
  if (p.amount !== undefined && p.minSalary === undefined && p.minPrice === undefined && p.__amount === undefined) p.__amount = p.amount;
  if (p.price !== undefined && p.minSalary === undefined && p.minPrice === undefined && p.__amount === undefined) p.__amount = p.price;
  if (p.ad_type !== undefined && p.kind === undefined) p.kind = p.ad_type;
  if (p.type !== undefined && p.kind === undefined) p.kind = p.type;
  if (p.kind !== undefined) p.kind = normalizeKind(p.kind);
  if (p.status !== undefined) p.status = String(p.status).trim().toUpperCase();
  return p;
}

/**
 * Create a job-seeker or credential-rental ad. Status is always PENDING;
 * only an ADMIN or SUPER_ADMIN can approve it for public display.
 */
export async function createJobAd(rawPayload = {}, userId = null) {
  const payload = normalizePayload(rawPayload);
  const kind = typeof payload.kind === 'string' ? payload.kind.trim().toUpperCase() : '';
  if (!JOB_AD_KINDS.includes(kind)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'نوع آگهی نامعتبر است');
  }

  const fullName = requireText(payload.fullName, 'نام و نام خانوادگی', { min: 3, max: 120 });
  const age = requireAge(payload.age);
  const city = requireText(payload.city, 'شهر محل اقامت', { min: 2, max: 80 });
  const province = payload.province != null ? requireText(payload.province, 'استان', { min: 2, max: 80, optional: true }) : null;
  const education = requireText(payload.education, 'مدرک تحصیلی', { min: 2, max: 150 });
  const technicalCertRaw = typeof payload.technicalCert === 'string' ? payload.technicalCert.trim() : '';
  if (technicalCertRaw.length > 200) {
    throw new AppError(400, 'VALIDATION_ERROR', 'مدرک فنی بیش از حد مجاز است');
  }
  const workExperience = requireText(payload.workExperience, 'سابقه شغلی', { min: 2, max: 500 });
  const description = payload.description != null ? requireText(payload.description, 'توضیحات', { min: 0, max: 2000, optional: true }) : null;
  const phone = normalizePhone(payload.phone);

  const data = {
    kind,
    fullName,
    age,
    city,
    province,
    education,
    technicalCert: technicalCertRaw || null,
    workExperience,
    description,
    phone,
    status: 'PENDING',
    userId: userId ? String(userId) : null,
  };

  const amountValue = payload.__amount !== undefined ? payload.__amount : (kind === 'JOB_SEEKER' ? payload.minSalary : payload.minPrice);
  if (kind === 'JOB_SEEKER') {
    data.minSalary = requireAmount(amountValue ?? payload.minSalary, 'حداقل حقوق درخواستی');
  } else {
    data.minPrice = requireAmount(amountValue ?? payload.minPrice, 'حداقل قیمت درخواستی');
  }

  return prisma.marketJobAd.create({
    data,
    select: {
      id: true,
      kind: true,
      fullName: true,
      age: true,
      city: true,
      province: true,
      education: true,
      technicalCert: true,
      workExperience: true,
      description: true,
      minSalary: true,
      minPrice: true,
      status: true,
      createdAt: true,
    },
  });
}

/** Signed-in user's own submitted ads with review status. Phone is returned to owner. */
export async function listMyJobAds(userId) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');
  return prisma.marketJobAd.findMany({
    where: { userId: String(userId) },
    orderBy: { createdAt: 'desc' },
    select: MY_JOB_AD_FIELDS,
  });
}

/** Admin listing: includes contact phone. Supports status and kind/type filter. */
export async function listJobAds(query = {}) {
  const statusRaw = typeof query.status === 'string' ? query.status.trim().toUpperCase() : '';
  const rawType = query.type ?? query.kind ?? query.ad_type ?? query.adType;
  const typeRaw = typeof rawType === 'string' ? normalizeKind(rawType) : '';
  const where = {};
  if (['PENDING', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(statusRaw)) where.status = statusRaw;
  if (['JOB_SEEKER', 'CREDENTIAL_RENT'].includes(typeRaw)) where.kind = typeRaw;

  return prisma.marketJobAd.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: ADMIN_JOB_AD_FIELDS,
  });
}

/**
 * Edit all fields of a job ad by admin/super admin. Sets adminEdited flag.
 */
export async function updateJobAd(id, rawPayload = {}, actorId = null) {
  const payload = normalizePayload(rawPayload);
  if (!id) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه آگهی الزامی است');
  const existing = await prisma.marketJobAd.findUnique({ where: { id }, select: { id: true, kind: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'آگهی یافت نشد');

  const data = { adminEdited: true };
  if (payload.adminEditNote !== undefined) {
    data.adminEditNote = typeof payload.adminEditNote === 'string' ? payload.adminEditNote.trim() || null : null;
  }

  if (payload.kind !== undefined) {
    const kind = String(payload.kind).trim().toUpperCase();
    if (!JOB_AD_KINDS.includes(kind)) throw new AppError(400, 'VALIDATION_ERROR', 'نوع آگهی نامعتبر است');
    data.kind = kind;
  }
  const kind = data.kind ?? existing.kind;
  if (payload.__amount !== undefined) {
    if (kind === 'JOB_SEEKER') payload.minSalary = payload.__amount;
    else payload.minPrice = payload.__amount;
  }

  if (payload.fullName !== undefined) data.fullName = requireText(payload.fullName, 'نام و نام خانوادگی', { min: 3, max: 120 });
  if (payload.age !== undefined) data.age = requireAge(payload.age);
  if (payload.city !== undefined) data.city = requireText(payload.city, 'شهر محل اقامت', { min: 2, max: 80 });
  if (payload.province !== undefined) data.province = payload.province === null || payload.province === '' ? null : requireText(payload.province, 'استان', { min: 2, max: 80, optional: true });
  if (payload.education !== undefined) data.education = requireText(payload.education, 'مدرک تحصیلی', { min: 2, max: 150 });
  if (payload.technicalCert !== undefined) {
    const t = typeof payload.technicalCert === 'string' ? payload.technicalCert.trim() : '';
    if (t.length > 200) throw new AppError(400, 'VALIDATION_ERROR', 'مدرک فنی بیش از حد مجاز است');
    data.technicalCert = t || null;
  }
  if (payload.workExperience !== undefined) data.workExperience = requireText(payload.workExperience, 'سابقه شغلی', { min: 2, max: 500 });
  if (payload.description !== undefined) data.description = payload.description === null || payload.description === '' ? null : requireText(payload.description, 'توضیحات', { min: 0, max: 2000, optional: true });
  if (payload.phone !== undefined) data.phone = normalizePhone(payload.phone);
  if (payload.minSalary !== undefined) data.minSalary = requireAmount(payload.minSalary, 'حداقل حقوق درخواستی');
  if (payload.minPrice !== undefined) data.minPrice = requireAmount(payload.minPrice, 'حداقل قیمت درخواستی');

  // ensure correct amount field per kind
  if (payload.kind !== undefined) {
    if (kind === 'JOB_SEEKER') data.minPrice = null;
    else data.minSalary = null;
  }

  if (payload.status !== undefined) {
    const st = String(payload.status).trim().toUpperCase();
    if (['PENDING', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(st)) data.status = st;
  }

  const updated = await prisma.marketJobAd.update({
    where: { id },
    data,
    select: ADMIN_JOB_AD_FIELDS,
  });

  // sync alias fields
  return updated;
}

export async function moderateJobAd({ id, status, reviewedById, reviewNote } = {}) {
  if (!id) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه آگهی الزامی است');
  if (status !== 'APPROVED' && status !== 'REJECTED' && status !== 'ARCHIVED') {
    throw new AppError(400, 'VALIDATION_ERROR', 'وضعیت بازبینی نامعتبر است');
  }

  const existing = await prisma.marketJobAd.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'آگهی یافت نشد');

  const note = typeof reviewNote === 'string' ? reviewNote.trim() : '';

  const data = {
    status,
    reviewedById: reviewedById ? String(reviewedById) : null,
    reviewNote: note || null,
    reviewedAt: new Date(),
  };
  if (status === 'APPROVED') {
    data.approvedBy = reviewedById ? String(reviewedById) : null;
    data.approvedAt = new Date();
    data.rejectedReason = null;
  } else if (status === 'REJECTED') {
    data.rejectedReason = note || null;
    data.approvedBy = null;
    data.approvedAt = null;
  }

  return prisma.marketJobAd.update({
    where: { id },
    data,
    select: ADMIN_JOB_AD_FIELDS,
  });
}

export async function archiveJobAd(id, actorId = null) {
  return moderateJobAd({ id, status: 'ARCHIVED', reviewedById: actorId });
}