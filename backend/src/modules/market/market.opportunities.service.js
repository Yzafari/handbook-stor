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
  education: true,
  technicalCert: true,
  workExperience: true,
  minSalary: true,
  minPrice: true,
  createdAt: true,
};

const ADMIN_JOB_AD_FIELDS = {
  ...PUBLIC_JOB_AD_FIELDS,
  phone: true,
  status: true,
  reviewNote: true,
  reviewedById: true,
  reviewedAt: true,
  userId: true,
  updatedAt: true,
};

const MY_JOB_AD_FIELDS = {
  ...PUBLIC_JOB_AD_FIELDS,
  status: true,
  reviewNote: true,
  reviewedAt: true,
};

/**
 * Public job list: approved job ads (contact phone is never selected) plus
 * legacy active market jobs, newest first.
 */
export async function listJobs() {
  const [ads, legacy] = await Promise.all([
    prisma.marketJobAd.findMany({
      where: { status: 'APPROVED' },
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
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
}

function normalizePhone(value) {
  const digits = toAsciiDigits(value).replace(/[\s\-()]/g, '');
  if (/^09\d{9}$/.test(digits)) return digits;
  if (/^989\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  throw new AppError(400, 'VALIDATION_ERROR', 'شماره تماس معتبر وارد کنید');
}

function requireText(value, label, { min = 2, max = 200 } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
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
  const raw = toAsciiDigits(value).replace(/[,\s]/g, '');
  if (!/^\d+$/.test(raw)) throw new AppError(400, 'VALIDATION_ERROR', `${label} را به تومان و به عدد وارد کنید`);
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} معتبر نیست`);
  }
  return amount;
}

const JOB_AD_KINDS = ['JOB_SEEKER', 'CREDENTIAL_RENT'];

/**
 * Create a job-seeker or credential-rental ad. Status is always PENDING;
 * only an ADMIN or SUPER_ADMIN can approve it for public display.
 */
export async function createJobAd(payload = {}, userId = null) {
  const kind = typeof payload.kind === 'string' ? payload.kind.trim().toUpperCase() : '';
  if (!JOB_AD_KINDS.includes(kind)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'نوع آگهی نامعتبر است');
  }

  const fullName = requireText(payload.fullName, 'نام و نام خانوادگی', { min: 3, max: 120 });
  const age = requireAge(payload.age);
  const city = requireText(payload.city, 'شهر محل اقامت', { min: 2, max: 80 });
  const education = requireText(payload.education, 'مدرک تحصیلی', { min: 2, max: 150 });
  const technicalCertRaw = typeof payload.technicalCert === 'string' ? payload.technicalCert.trim() : '';
  if (technicalCertRaw.length > 200) {
    throw new AppError(400, 'VALIDATION_ERROR', 'مدرک فنی بیش از حد مجاز است');
  }
  const workExperience = requireText(payload.workExperience, 'سابقه شغلی', { min: 2, max: 500 });
  const phone = normalizePhone(payload.phone);

  const data = {
    kind,
    fullName,
    age,
    city,
    education,
    technicalCert: technicalCertRaw || null,
    workExperience,
    phone,
    status: 'PENDING',
    userId: userId ? String(userId) : null,
  };

  if (kind === 'JOB_SEEKER') {
    data.minSalary = requireAmount(payload.minSalary, 'حداقل حقوق درخواستی');
  } else {
    data.minPrice = requireAmount(payload.minPrice, 'حداقل قیمت درخواستی');
  }

  return prisma.marketJobAd.create({
    data,
    select: {
      id: true,
      kind: true,
      fullName: true,
      age: true,
      city: true,
      education: true,
      technicalCert: true,
      workExperience: true,
      minSalary: true,
      minPrice: true,
      status: true,
      createdAt: true,
    },
  });
}

/** Signed-in user's own submitted ads with review status. No phone is returned. */
export async function listMyJobAds(userId) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');
  return prisma.marketJobAd.findMany({
    where: { userId: String(userId) },
    orderBy: { createdAt: 'desc' },
    select: MY_JOB_AD_FIELDS,
  });
}

/** Admin listing: includes contact phone. */
export async function listJobAds(query = {}) {
  const status = typeof query.status === 'string' ? query.status.trim().toUpperCase() : '';
  const where = ['PENDING', 'APPROVED', 'REJECTED'].includes(status) ? { status } : {};

  return prisma.marketJobAd.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: ADMIN_JOB_AD_FIELDS,
  });
}

export async function moderateJobAd({ id, status, reviewedById, reviewNote } = {}) {
  if (!id) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه آگهی الزامی است');
  if (status !== 'APPROVED' && status !== 'REJECTED') {
    throw new AppError(400, 'VALIDATION_ERROR', 'وضعیت بازبینی نامعتبر است');
  }

  const existing = await prisma.marketJobAd.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'آگهی یافت نشد');

  const note = typeof reviewNote === 'string' ? reviewNote.trim() : '';

  return prisma.marketJobAd.update({
    where: { id },
    data: {
      status,
      reviewedById: reviewedById ? String(reviewedById) : null,
      reviewNote: note || null,
      reviewedAt: new Date(),
    },
    select: ADMIN_JOB_AD_FIELDS,
  });
}
