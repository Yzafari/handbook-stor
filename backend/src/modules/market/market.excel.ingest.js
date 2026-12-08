import { promises as fs } from 'node:fs';
import path from 'node:path';
import prisma from '../../config/database.js';
import logger from '../../utils/logger.util.js';
import { sha256 } from './market.excel.parser.js';
import { runStoreImport } from './market.excel.import.js';
import { recomputeForStore } from './market.availability.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';

const signatures = new Map();
const missingCounts = new Map();
const FILE_NAME_PATTERN = /^Store_([A-Za-z0-9]+)\.xlsx$/;
const MAX_FILES_PER_RUN = 50;
const MISSING_FILE_THRESHOLD = 2;
const MISSING_FILE_ALERT_INTERVAL_MS = 60 * 60 * 1000;

let lastMissingFileAlertAt = 0;

export async function ingestStoreFilesDirectory() {
  const dir = process.env.MARKET_STORE_FILES_DIR;
  if (!dir) return { skipped: true };

  let names;
  try {
    names = await fs.readdir(dir);
  } catch (error) {
    logger.error('Failed to read market store files directory:', error);
    return { error: true };
  }

  const matchingFiles = names
    .map(name => ({ name, match: name.match(FILE_NAME_PATTERN) }))
    .filter(entry => entry.match);
  const presentStoreCodes = new Set(
    matchingFiles.map(entry => entry.match[1]),
  );

  const maxBytes = Number(
    process.env.MARKET_IMPORT_MAX_BYTES || 10 * 1024 * 1024,
  );
  let processed = 0;
  let skippedUnchanged = 0;
  let hiddenStores = 0;
  let changedFilesProcessed = 0;

  for (const { name, match } of matchingFiles) {
    if (changedFilesProcessed >= MAX_FILES_PER_RUN) break;

    try {
      const code = match[1];
      const filePath = path.join(dir, name);
      const stats = await fs.stat(filePath);
      if (!stats.isFile() || stats.size > maxBytes) continue;

      const signature = `${stats.mtimeMs}:${stats.size}`;
      if (signatures.get(filePath) === signature) {
        skippedUnchanged += 1;
        continue;
      }

      const store = await prisma.marketStore.findUnique({
        where: { code },
        select: { id: true, status: true },
      });
      if (!store || store.status !== 'APPROVED') {
        signatures.set(filePath, signature);
        continue;
      }

      const buffer = await fs.readFile(filePath);
      const hash = sha256(buffer);
      const storedFile = await prisma.marketStoreFile.findUnique({
        where: { storeId: store.id },
        select: { fileHash: true },
      });

      if (storedFile?.fileHash === hash) {
        signatures.set(filePath, signature);
        skippedUnchanged += 1;
        continue;
      }

      changedFilesProcessed += 1;
      const job = await runStoreImport({
        buffer,
        fileName: name,
        source: 'SCHEDULED',
        actor: { id: null, role: 'SYSTEM' },
        scopeStoreId: store.id,
      });

      const refreshedFile = await prisma.marketStoreFile.findUnique({
        where: { storeId: store.id },
        select: { reportJobId: true, reportContent: true },
      });

      if (
        refreshedFile?.reportJobId === job.id
        && refreshedFile.reportContent
      ) {
        const temporaryReportPath = path.join(
          dir,
          `Store_${code}.report.xlsx.tmp`,
        );
        const reportPath = path.join(dir, `Store_${code}.report.xlsx`);
        await fs.writeFile(temporaryReportPath, refreshedFile.reportContent);
        await fs.rename(temporaryReportPath, reportPath);
      }

      signatures.set(filePath, signature);
      missingCounts.set(store.id, 0);
      processed += 1;
    } catch (error) {
      logger.error(`Failed to ingest market store file "${name}":`, error);
    }
  }

  const scheduledFiles = await prisma.marketStoreFile.findMany({
    where: { source: 'SCHEDULED' },
    select: { storeId: true },
  });

  if (matchingFiles.length === 0 && scheduledFiles.length > 0) {
    logger.error('No matching market store files were found in the configured directory.');
    const now = Date.now();
    if (now - lastMissingFileAlertAt >= MISSING_FILE_ALERT_INTERVAL_MS) {
      lastMissingFileAlertAt = now;
      try {
        await notifyAdmins(
          'فایل‌های فروشگاه بازار پیدا نشد',
          'هیچ فایل ورودی فروشگاهی در پوشه پیکربندی‌شده پیدا نشد.',
        );
      } catch (error) {
        logger.error('Failed to notify admins about missing market store files:', error);
      }
    }
    return { processed, skippedUnchanged, hiddenStores };
  }

  for (const { storeId } of scheduledFiles) {
    const store = await prisma.marketStore.findUnique({
      where: { id: storeId },
      select: { code: true },
    });
    if (!store) continue;

    if (presentStoreCodes.has(store.code)) {
      missingCounts.set(storeId, 0);
      continue;
    }

    const count = (missingCounts.get(storeId) ?? 0) + 1;
    missingCounts.set(storeId, count);
    if (count < MISSING_FILE_THRESHOLD) continue;

    try {
      await prisma.$transaction(async tx => {
        await tx.marketListing.updateMany({
          where: {
            storeId,
            status: { in: ['ACTIVE', 'UNAVAILABLE'] },
          },
          data: { status: 'HIDDEN' },
        });
        await recomputeForStore(tx, storeId);
        await writeAudit(tx, {
          actor: { id: null, role: 'SYSTEM' },
          action: 'MARKET_STORE_FILE_REMOVED',
          entity: 'MARKET_STORE',
          entityId: storeId,
          previous: null,
          next: { storeId, status: 'HIDDEN' },
          reason: 'Scheduled store file was missing for consecutive ingestion runs.',
        });
      });
      missingCounts.set(storeId, 0);
      hiddenStores += 1;
    } catch (error) {
      logger.error(`Failed to hide listings for store "${storeId}":`, error);
    }
  }

  return { processed, skippedUnchanged, hiddenStores };
}
