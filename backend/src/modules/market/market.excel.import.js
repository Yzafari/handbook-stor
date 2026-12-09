import prisma from '../../config/database.js';
import logger from '../../utils/logger.util.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';
import { recomputeHasAvailable } from './market.availability.js';
import { buildStoreReport } from './market.excel.report.js';
import { parseStoreWorkbook, sha256 } from './market.excel.parser.js';

// POLICY: every sheet belongs to exactly one store; every row is independent; an invalid row never blocks other rows; an existing listing of an invalid row becomes UNAVAILABLE; a row removed from the sheet makes its listing UNAVAILABLE; a sheet with SHEET_ACTIVE = NO hides all listings of that store (HIDDEN); nothing is ever deleted; product-level fields (name, description, images, brand, specs, category, manufacturer) can be changed only by the store recorded in MarketProduct.ownerStoreId; INACTIVE, SUSPENDED, PENDING_REVIEW and DRAFT listings are decided by support and the import never changes their status.

function normalizeName(value) {
  return String(value ?? '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ');
}

const PRODUCT_CHUNK_SIZE = 500;

class DryRunRollback extends Error {
  constructor(result) {
    super('Dry run transaction rollback');
    this.result = result;
  }
}

function splitIntoChunks(values, size = PRODUCT_CHUNK_SIZE) {
  const result = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

async function applySheet(sheet, { actor, dryRun = false } = {}) {
  const summary = {
    hidden: false,
    rowsOk: 0,
    rowsError: 0,
    productsCreated: 0,
    productsUpdated: 0,
    listingsCreated: 0,
    listingsUpdated: 0,
    listingsUnchanged: 0,
    priceChanges: 0,
    priceLockedSkipped: 0,
    listingsMarkedUnavailable: 0,
  };
  const rowResults = new Map();
  const errorsList = [];
  const touchedProductIds = new Set();
  let storeId = null;

  if (sheet.structuralErrors.length > 0) {
    for (const error of sheet.structuralErrors) {
      errorsList.push({
        sheet: sheet.name,
        row: null,
        column: error.column ?? null,
        code: error.code,
        message: error.message ?? error.code,
      });
    }
    return { sheet: sheet.name, status: 'SKIPPED', summary, rowResults, errorsList };
  }

  try {
    await prisma.$transaction(async tx => {
      const [lock] = await tx.$queryRaw`
        SELECT pg_try_advisory_xact_lock(hashtext(${sheet.storeCode})) AS locked
      `;
      if (!lock?.locked) {
        errorsList.push({
          sheet: sheet.name,
          row: null,
          column: null,
          code: 'STORE_IMPORT_BUSY',
          message: 'Another import is already processing this store.',
        });
        return;
      }

      const store = await tx.marketStore.findUnique({
        where: { code: sheet.storeCode },
        select: { id: true, status: true, priceUpdateMode: true },
      });
      if (!store) {
        errorsList.push({
          sheet: sheet.name,
          row: null,
          column: null,
          code: 'STORE_NOT_FOUND',
          message: 'Store was not found.',
        });
        return;
      }
      if (store.status !== 'APPROVED') {
        errorsList.push({
          sheet: sheet.name,
          row: null,
          column: null,
          code: 'STORE_NOT_APPROVED',
          message: 'Store is not approved.',
        });
        return;
      }

      storeId = store.id;

      const listings = await tx.marketListing.findMany({
        where: { storeId: store.id },
        include: { product: { select: { id: true, code: true } } },
      });
      const listingsByCode = new Map(
        listings.map(listing => [listing.product.code, listing]),
      );

      if (!sheet.active) {
        const hidden = await tx.marketListing.updateMany({
          where: {
            storeId: store.id,
            status: { in: ['ACTIVE', 'UNAVAILABLE'] },
          },
          data: { status: 'HIDDEN' },
        });
        summary.hidden = true;
        summary.listingsHidden = hidden.count;
        for (const listing of listings) touchedProductIds.add(listing.productId);
        await recomputeHasAvailable(tx, [...touchedProductIds]);
        return;
      }

      const categories = await tx.marketCategory.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
      });
      const categoriesByName = new Map(
        categories.map(category => [normalizeName(category.name), category.id]),
      );

      const manufacturerNames = [
        ...new Set(
          sheet.rows
            .filter(row => row.data?.manufacturerName)
            .map(row => row.data.manufacturerName.trim()),
        ),
      ];
      if (manufacturerNames.length > 0) {
        await tx.marketManufacturer.createMany({
          data: manufacturerNames.map(name => ({ name })),
          skipDuplicates: true,
        });
      }
      const manufacturers = manufacturerNames.length > 0
        ? await tx.marketManufacturer.findMany({
          where: { name: { in: manufacturerNames } },
          select: { id: true, name: true },
        })
        : [];
      const manufacturersByName = new Map(
        manufacturers.map(manufacturer => [normalizeName(manufacturer.name), manufacturer.id]),
      );

      const rowStates = sheet.rows.map(row => {
        if (row.errors.length > 0) return { row, kind: 'ERROR', errors: row.errors };
        const categoryId = categoriesByName.get(normalizeName(row.data.categoryName));
        if (!categoryId) {
          return {
            row,
            kind: 'ERROR',
            errors: [{
              column: 'Category',
              code: 'CATEGORY_UNKNOWN',
              message: 'دسته‌بندی در سامانه پیدا نشد',
            }],
          };
        }
        return {
          row,
          kind: 'VALID',
          categoryId,
          manufacturerId: row.data.manufacturerName
            ? manufacturersByName.get(normalizeName(row.data.manufacturerName)) ?? null
            : null,
        };
      });

      const productCodes = [...new Set(
        rowStates
          .filter(state => state.kind === 'VALID')
          .map(state => state.row.data.productCode),
      )];
      const productsByCode = new Map();
      for (const codeChunk of splitIntoChunks(productCodes)) {
        const products = await tx.marketProduct.findMany({
          where: { code: { in: codeChunk } },
        });
        for (const product of products) productsByCode.set(product.code, product);
      }

      const listingsToCreate = [];
      const queuedProductIds = new Set();
      const priceHistoryToCreate = [];
      const productsToCreate = [];
      for (const state of rowStates) {
        if (state.kind !== 'VALID') continue;
        const { row } = state;
        const data = row.data;
        const product = productsByCode.get(data.productCode);
        if (!product) {
          productsToCreate.push({
            code: data.productCode,
            name: data.name,
            description: data.description,
            categoryId: state.categoryId,
            brand: data.brand,
            manufacturerId: state.manufacturerId,
            specs: data.specs ?? undefined,
            images: data.images,
            documents: data.documents,
            ownerStoreId: store.id,
            isActive: true,
          });
          state.productNeedsCreate = true;
          continue;
        }

        if (product.ownerStoreId !== store.id) {
          state.ownerMismatch = true;
          continue;
        }

        const productData = {
          name: data.name,
          description: data.description,
          categoryId: state.categoryId,
          brand: data.brand,
          manufacturerId: state.manufacturerId,
          specs: data.specs ?? null,
          images: data.images,
        };
        const changed = Object.entries(productData).some(([key, value]) => (
          JSON.stringify(product[key] ?? null) !== JSON.stringify(value ?? null)
        ));
        if (changed) {
          await tx.marketProduct.update({
            where: { id: product.id },
            data: productData,
          });
          Object.assign(product, productData);
          summary.productsUpdated += 1;
        }
      }

      if (productsToCreate.length > 0) {
        const created = await tx.marketProduct.createMany({
          data: productsToCreate,
          skipDuplicates: true,
        });
        summary.productsCreated += created.count;
        for (const codeChunk of splitIntoChunks(productsToCreate.map(product => product.code))) {
          const products = await tx.marketProduct.findMany({
            where: { code: { in: codeChunk } },
          });
          for (const product of products) productsByCode.set(product.code, product);
        }
      }

      for (const state of rowStates) {
        if (state.kind !== 'VALID') continue;
        const { row } = state;
        const product = productsByCode.get(row.data.productCode);
        if (!product) {
          state.kind = 'ERROR';
          state.errors = [{
            column: 'Product_ID',
            code: 'PRODUCT_CREATE_FAILED',
            message: 'محصول ایجاد نشد',
          }];
          continue;
        }

        const existing = listingsByCode.get(row.data.productCode);
        const desiredStatus = row.data.availability === 'OUT_OF_STOCK'
          ? 'UNAVAILABLE'
          : 'ACTIVE';
        const price = row.data.price;
        const priceValue = price === null ? null : price;
        const listingData = {
          inventoryQuantity: row.data.inventoryQuantity,
          minOrderQuantity: row.data.minOrderQuantity,
          availability: row.data.availability,
          currency: row.data.currency,
        };

        if (!existing) {
          if (queuedProductIds.has(product.id)) {
            state.kind = 'ERROR';
            state.errors = [{
              column: 'Product_ID',
              code: 'DUPLICATE_PRODUCT_ROW',
              message: 'این کد محصول در همین شیت تکراری است',
            }];
            continue;
          }
          queuedProductIds.add(product.id);
          listingsToCreate.push({
            productId: product.id,
            storeId: store.id,
            ...listingData,
            price: priceValue,
            priceVerified: row.data.priceVerified,
            lastPriceUpdate: priceValue === null ? null : new Date(),
            status: desiredStatus,
          });
          summary.listingsCreated += 1;
          touchedProductIds.add(product.id);
          continue;
        }

        const locked = store.priceUpdateMode === 'PRICE_LOCKED';
        const updateData = { ...listingData };
        let priceChanged = false;
        const existingPrice = existing.price === null ? null : String(existing.price);
        if (locked) {
          summary.priceLockedSkipped += 1;
          state.messages = [...(state.messages ?? []), 'قیمت به‌دلیل قفل قیمت تغییر نکرد'];
        } else if (priceValue !== existingPrice) {
          updateData.price = priceValue;
          updateData.priceVerified = row.data.priceVerified;
          updateData.lastPriceUpdate = priceValue === null ? null : new Date();
          priceChanged = true;
        }

        if (['ACTIVE', 'UNAVAILABLE', 'HIDDEN'].includes(existing.status)) {
          updateData.status = desiredStatus;
        }

        const changed = Object.entries(updateData).some(([key, value]) => {
          if (key === 'price') {
            return (existing.price === null ? null : String(existing.price)) !== value;
          }
          return existing[key] !== value;
        });

        if (changed) {
          await tx.marketListing.update({
            where: { id: existing.id },
            data: updateData,
          });
          Object.assign(existing, updateData);
          summary.listingsUpdated += 1;
          touchedProductIds.add(product.id);
        } else {
          summary.listingsUnchanged += 1;
        }

        if (priceChanged) {
          priceHistoryToCreate.push({
            listingId: existing.id,
            oldPrice: existingPrice,
            newPrice: priceValue,
            source: 'IMPORT',
            actorId: actor?.id ?? null,
          });
          summary.priceChanges += 1;
        }
      }

      if (listingsToCreate.length > 0) {
        for (const chunk of splitIntoChunks(listingsToCreate)) {
          await tx.marketListing.createMany({ data: chunk });
        }

        // createMany does not return rows, so reload the new listings to get their ids.
        const createdListings = [];
        for (const productIdChunk of splitIntoChunks(listingsToCreate.map(listing => listing.productId))) {
          const found = await tx.marketListing.findMany({
            where: { storeId: store.id, productId: { in: productIdChunk } },
            include: { product: { select: { id: true, code: true } } },
          });
          createdListings.push(...found);
        }

        const createdPrices = new Map(
          listingsToCreate.map(listing => [listing.productId, listing.price]),
        );
        for (const listing of createdListings) {
          listingsByCode.set(listing.product.code, listing);
          const price = createdPrices.get(listing.productId);
          if (price !== null && price !== undefined) {
            priceHistoryToCreate.push({
              listingId: listing.id,
              oldPrice: null,
              newPrice: price,
              source: 'IMPORT',
              actorId: actor?.id ?? null,
            });
            summary.priceChanges += 1;
          }
        }
      }

      for (const chunk of splitIntoChunks(priceHistoryToCreate)) {
        await tx.marketPriceHistory.createMany({ data: chunk });
      }

      for (const state of rowStates) {
        const { row } = state;
        if (state.kind === 'ERROR') {
          const message = state.errors.map(error => error.message).join('; ');
          rowResults.set(row.rowNumber, { ok: false, message });
          summary.rowsError += 1;
          for (const error of state.errors) {
            errorsList.push({
              sheet: sheet.name,
              row: row.rowNumber,
              column: error.column ?? null,
              code: error.code,
              message: error.message,
            });
          }

          const existing = row.values?.Product_ID
            ? listingsByCode.get(row.values.Product_ID)
            : null;
          if (existing && ['ACTIVE', 'HIDDEN'].includes(existing.status)) {
            await tx.marketListing.update({
              where: { id: existing.id },
              data: { status: 'UNAVAILABLE' },
            });
            existing.status = 'UNAVAILABLE';
            summary.listingsMarkedUnavailable += 1;
            touchedProductIds.add(existing.productId);
          }
          continue;
        }

        const messages = [];
        if (state.ownerMismatch) {
          messages.push('اطلاعات محصول متعلق به فروشگاه دیگری است و تغییر نکرد');
        }
        messages.push(...(state.messages ?? []));
        rowResults.set(row.rowNumber, {
          ok: true,
          message: messages.join('؛ ') || 'با موفقیت وارد شد',
        });
        summary.rowsOk += 1;
      }

      const sheetProductCodes = new Set(
        sheet.rows.map(row => row.values?.Product_ID).filter(Boolean),
      );
      const removedListings = listings.filter(listing =>
        !sheetProductCodes.has(listing.product.code)
        && ['ACTIVE', 'HIDDEN'].includes(listing.status),
      );

      if (removedListings.length > 0) {
        await tx.marketListing.updateMany({
          where: {
            storeId: store.id,
            productId: { in: removedListings.map(listing => listing.productId) },
            status: { in: ['ACTIVE', 'HIDDEN'] },
          },
          data: { status: 'UNAVAILABLE' },
        });
        summary.listingsRemovedUnavailable = removedListings.length;
        for (const listing of removedListings) touchedProductIds.add(listing.productId);
      }

      await recomputeHasAvailable(tx, [...touchedProductIds]);

      if (dryRun) {
        throw new DryRunRollback({
          summary,
          rowResults,
          errorsList,
          touchedProductIds: [...touchedProductIds],
          storeId: store.id,
        });
      }
    }, { timeout: 120000, maxWait: 10000 });
  } catch (error) {
    if (error instanceof DryRunRollback) {
      return {
        sheet: sheet.name,
        status: 'APPLIED',
        summary: error.result.summary,
        rowResults: error.result.rowResults,
        errorsList: error.result.errorsList,
        touchedProductIds: error.result.touchedProductIds,
        storeId: error.result.storeId,
        rolledBack: true,
      };
    }
    logger.error(error);
    errorsList.push({
      sheet: sheet.name,
      row: null,
      column: null,
      code: 'SHEET_IMPORT_FAILED',
      message: error.message ?? 'Sheet import failed.',
    });
    return { sheet: sheet.name, status: 'FAILED', summary, rowResults, errorsList };
  }

  const skipped = errorsList.some(error =>
    ['STORE_IMPORT_BUSY', 'STORE_NOT_FOUND', 'STORE_NOT_APPROVED'].includes(error.code),
  );
  const result = {
    sheet: sheet.name,
    status: skipped ? 'SKIPPED' : 'APPLIED',
    summary,
    rowResults,
    errorsList,
    touchedProductIds: [...touchedProductIds],
    storeId,
  };

  if (result.status === 'APPLIED' && !dryRun) {
    await writeAudit(prisma, {
      actor,
      action: 'MARKET_IMPORT_SHEET_APPLIED',
      entity: 'MARKET_IMPORT_JOB',
      entityId: result.storeId,
      previous: null,
      next: { jobId: undefined, sheet: sheet.name, summary },
    });
  }

  return result;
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
      sheetResults.push(await applySheet(sheet, { actor, dryRun }));
    } catch (err) {
      logger.error(err);
      sheetResults.push({
        sheet: sheet.name,
        status: 'FAILED',
        errorsList: [{
          sheet: sheet.name,
          row: null,
          column: null,
          code: 'SHEET_IMPORT_FAILED',
          message: err.message ?? 'Sheet import failed.',
        }],
      });
    }
  }

  if (sheets.length === 1 && !dryRun && sheetResults[0]?.status === 'APPLIED') {
    const result = sheetResults[0];
    const reportContent = await buildStoreReport(
      buffer,
      sheets[0].storeCode,
      result.rowResults,
      {
        ...result.summary,
        removedCount: result.summary.listingsRemovedUnavailable ?? 0,
      },
    );
    if (result.storeId) {
      await prisma.marketStoreFile.upsert({
        where: { storeId: result.storeId },
        create: {
          storeId: result.storeId,
          fileName,
          fileHash: sha256(buffer),
          source,
          content: buffer,
          reportContent,
          reportJobId: job.id,
        },
        update: {
          fileName,
          fileHash: sha256(buffer),
          source,
          content: buffer,
          reportContent,
          reportJobId: job.id,
        },
      });
    }
  }

  const allErrors = [
    ...errors,
    ...sheetResults.flatMap(result => result.errorsList ?? []),
  ].slice(0, 1000);

  if (allErrors.length > 0) {
    await prisma.marketImportError.createMany({
      data: allErrors.map(error => ({
        jobId: job.id,
        sheet: error.sheet ?? null,
        row: error.row ?? null,
        column: error.column ?? null,
        code: error.code,
        message: error.message ?? error.code,
      })),
    });
  }

  const hasFailed = sheetResults.some(result => result.status === 'FAILED');
  const hasIssues = allErrors.length > 0
    || sheetResults.some(result => result.status === 'SKIPPED')
    || sheetResults.some(result => (result.summary?.rowsError ?? 0) > 0);
  const status = hasFailed && sheetResults.every(result => result.status === 'FAILED')
    ? 'FAILED'
    : hasIssues
      ? 'PARTIAL'
      : 'SUCCEEDED';

  const summary = {
    sheets: sheets.length,
    sheetsApplied: sheetResults.filter(result => result.status === 'APPLIED').length,
    sheetsSkipped: sheetResults.filter(result => result.status === 'SKIPPED').length,
    sheetsFailed: sheetResults.filter(result => result.status === 'FAILED').length,
    ...Object.fromEntries(
      [
        'productsCreated',
        'productsUpdated',
        'listingsCreated',
        'listingsUpdated',
        'listingsUnchanged',
        'priceChanges',
        'priceLockedSkipped',
        'listingsMarkedUnavailable',
        'listingsRemovedUnavailable',
        'listingsHidden',
        'rowsOk',
        'rowsError',
      ].map(key => [
        key,
        sheetResults.reduce((total, result) => total + (result.summary?.[key] ?? 0), 0),
      ]),
    ),
  };

  const finishedJob = await prisma.marketImportJob.update({
    where: { id: job.id },
    data: {
      status,
      finishedAt: new Date(),
      errorCount: allErrors.length,
      summary,
    },
  });

  await writeAudit(prisma, {
    actor,
    action: 'MARKET_IMPORT_RUN',
    entity: 'MARKET_IMPORT_JOB',
    entityId: job.id,
    previous: null,
    next: { status, summary },
  });

  if (status === 'FAILED') {
    await notifyAdmins(
      'فایل ورود اطلاعات بازار ناموفق بود',
      `ورود فایل ${fileName} با خطا مواجه شد.`,
    );
  }

  return finishedJob;
}
