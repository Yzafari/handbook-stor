import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { buildStoreTemplate } from './market.excel.report.js';
import { runStoreImport } from './market.excel.import.js';

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 50;

function pagination({ page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, Number.parseInt(limit, 10) || DEFAULT_PAGE_LIMIT));
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
}

function withSummaryTotals(job) {
  const summary = job?.summary ?? {};
  return {
    ...job,
    summary: {
      ...summary,
      totals: {
        productsCreated: summary.productsCreated ?? 0,
        listingsCreated: summary.listingsCreated ?? 0,
        listingsUpdated: summary.listingsUpdated ?? 0,
        priceChanges: summary.priceChanges ?? 0,
        rowsOk: summary.rowsOk ?? 0,
        rowsError: summary.rowsError ?? 0,
      },
    },
  };
}

export async function getSellerStore(userId) {
  const store = await prisma.marketStore.findFirst({
    where: {
      status: 'APPROVED',
      OR: [
        { ownerUserId: userId },
        { members: { some: { userId } } },
      ],
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true, code: true, name: true, phone: true },
  });

  if (!store) {
    throw new AppError(403, 'NOT_A_SELLER', 'برای حساب شما فروشگاه تأییدشده‌ای ثبت نشده است');
  }

  return store;
}

export async function getAdminStore(storeId) {
  const store = await prisma.marketStore.findUnique({
    where: { id: storeId },
    select: { id: true, code: true, name: true, phone: true, status: true },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  return store;
}

export async function getStoreFileBuffer(store) {
  const stored = await prisma.marketStoreFile.findUnique({
    where: { storeId: store.id },
    select: { fileName: true, content: true },
  });

  if (stored?.content) {
    const content = Buffer.from(stored.content);
    if (content.length > 0) {
      return {
        fileName: stored.fileName || `Store_${store.code}.xlsx`,
        buffer: content,
      };
    }
  }

  return {
    fileName: `Store_${store.code}.xlsx`,
    buffer: await buildStoreTemplate({ code: store.code, phone: store.phone }),
  };
}

export async function importStoreFile({ store, buffer, fileName, actor, source }) {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
  }

  const job = await runStoreImport({
    buffer,
    fileName,
    source,
    actor,
    scopeStoreId: store.id,
  });

  return withSummaryTotals(job);
}

export async function listStoreImportJobs(storeId, query = {}) {
  const { page, limit, skip } = pagination(query);
  const where = { scopeStoreId: storeId };

  const [jobs, total] = await Promise.all([
    prisma.marketImportJob.findMany({
      where,
      orderBy: { startedAt: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        source: true,
        fileName: true,
        status: true,
        dryRun: true,
        scopeStoreId: true,
        startedAt: true,
        finishedAt: true,
        summary: true,
        errorCount: true,
      },
    }),
    prisma.marketImportJob.count({ where }),
  ]);

  return {
    items: jobs.map((job) => ({ ...job, createdAt: job.startedAt })),
    page,
    limit,
    total,
  };
}

export async function getStoreImportJob(storeId, jobId) {
  const job = await prisma.marketImportJob.findFirst({
    where: {
      id: jobId,
      ...(storeId ? { scopeStoreId: storeId } : {}),
    },
    include: { errors: true },
  });

  if (!job) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'سابقه ایمپورت یافت نشد');
  }

  return job;
}

export async function listAllImportJobs(query = {}) {
  const { page, limit, skip } = pagination(query);
  const where = query.scopeStoreId ? { scopeStoreId: query.scopeStoreId } : {};

  const [jobs, total] = await Promise.all([
    prisma.marketImportJob.findMany({
      where,
      orderBy: { startedAt: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        source: true,
        fileName: true,
        status: true,
        dryRun: true,
        scopeStoreId: true,
        startedAt: true,
        finishedAt: true,
        summary: true,
        errorCount: true,
      },
    }),
    prisma.marketImportJob.count({ where }),
  ]);

  return {
    items: jobs.map((job) => ({ ...job, createdAt: job.startedAt })),
    page,
    limit,
    total,
  };
}
