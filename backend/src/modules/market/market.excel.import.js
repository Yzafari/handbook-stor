import prisma from '../../config/database.js';
import logger from '../../utils/logger.util.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';
import { recomputeHasAvailable } from './market.availability.js';
import { buildStoreReport } from './market.excel.report.js';
import { parseStoreWorkbook, sha256 } from './market.excel.parser.js';

// POLICY: every sheet belongs to exactly one store; every row is independent; an invalid row never blocks other rows; an existing listing of an invalid row becomes UNAVAILABLE; a row removed from the sheet makes its listing UNAVAILABLE; a sheet with SHEET_ACTIVE = NO hides all listings of that store (HIDDEN); nothing is ever deleted; product-level fields (name, description, images, brand, specs, category, manufacturer) can be changed only by the store recorded in MarketProduct.ownerStoreId; INACTIVE, SUSPENDED, PENDING_REVIEW and DRAFT listings are decided by support and the import never changes their status.

async function applySheet(sheet) {
  return { sheet: sheet.name, status: 'SKIPPED' };
}

export async function runStoreImport({
  buffer,
  fileName,
  source,
  actor,
  scopeStoreId = null,
  dryRun = false,
}) {
  const job = await prisma.marketImportJob.create({
    data: {
      source,
      fileName,
      fileHash: sha256(buffer),
      fileSize: buffer.length,
      dryRun,
      scopeStoreId,
      startedById: actor?.id ?? null,
    },
  });

  const parsed = await parseStoreWorkbook(buffer);
  const errors = [...parsed.fileErrors];
  let sheets = parsed.sheets;

  if (scopeStoreId) {
    const scopedStore = await prisma.marketStore.findUnique({
      where: { id: scopeStoreId },
      select: { code: true },
    });

    if (!scopedStore) {
      errors.push({ code: 'SHEET_NOT_FOUND' });
      sheets = [];
    } else {
      const ownedSheets = sheets.filter(sheet => sheet.storeCode === scopedStore.code);
      if (ownedSheets.length === 0) {
        errors.push({ code: 'SHEET_NOT_FOUND', storeId: scopeStoreId });
      } else {
        for (const sheet of sheets) {
          if (sheet.storeCode !== scopedStore.code) {
            errors.push({
              code: 'SHEET_NOT_OWNED',
              sheet: sheet.name,
              storeId: scopeStoreId,
            });
          }
        }
        sheets = ownedSheets;
      }
    }
  }

  if (errors.length > 0) {
    const finishedJob = await prisma.marketImportJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        finishedAt: new Date(),
        errorCount: errors.length,
        summary: { sheets: 0, sheetsApplied: 0, sheetsSkipped: 0 },
      },
    });

    if (parsed.fileErrors.length > 0) {
      await prisma.marketImportError.createMany({
        data: errors.slice(0, 1000).map(error => ({
          jobId: job.id,
          sheet: error.sheet ?? null,
          row: error.row ?? null,
          column: error.column ?? null,
          code: error.code,
          message: error.message ?? error.code,
        })),
      });
    }

    return finishedJob;
  }

  const sheetResults = [];
  for (const sheet of sheets) {
    try {
      sheetResults.push(await applySheet(sheet));
    } catch (err) {
      logger.error(err);
      sheetResults.push({ sheet: sheet.name, status: 'FAILED' });
    }
  }

  return prisma.marketImportJob.update({
    where: { id: job.id },
    data: {
      finishedAt: new Date(),
      summary: {
        sheets: sheets.length,
        sheetsApplied: sheetResults.filter(result => result.status === 'APPLIED').length,
        sheetsSkipped: sheetResults.filter(result => result.status === 'SKIPPED').length,
      },
    },
  });
}
