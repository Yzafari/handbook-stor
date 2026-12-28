import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import prisma from '../../config/database.js';

function normalizeText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

/** Supported sheet layouts: 6-column sellers workbook and legacy 7-column workbook (with product code). */
function detectLayout(worksheet) {
  const firstRow = worksheet.getRow(1).values || [];
  const headers = firstRow.map((value) => normalizeText(value));
  const hasCode = headers.some((header) => header.includes('کد'));
  if (hasCode) {
    return { code: 1, name: 2, brand: 3, description: 4, price: 5, image: 6, stock: 7 };
  }
  return { name: 1, brand: 2, description: 3, price: 4, image: 5, stock: 6 };
}

function stableCode(storeCode, name) {
  const hash = createHash('sha1').update(normalizeText(name)).digest('hex').slice(0, 8);
  return `XL-${storeCode}-${hash}`;
}

export async function syncStoredExcelToShop() {
  const stored = await prisma.marketExcelFile.findFirst({ orderBy: { createdAt: 'desc' } });
  if (!stored || !stored.content) return { stores: 0, products: 0, updated: 0 };

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(stored.content);

  let stores = 0;
  let products = 0;
  let updated = 0;

  for (const worksheet of workbook.worksheets) {
    // Sheet name is the store code; also accept a store name as a fallback.
    const store = await prisma.marketStore.findFirst({
      where: { OR: [{ code: worksheet.name }, { name: worksheet.name }] },
    });
    if (!store) continue;
    stores += 1;

    const layout = detectLayout(worksheet);
    const rows = [];
    worksheet.eachRow((row, idx) => {
      if (idx === 1) return; // header
      const vals = row.values || [];
      rows.push({
        code: layout.code ? vals[layout.code] : null,
        name: vals[layout.name],
        brand: vals[layout.brand],
        description: vals[layout.description],
        price: vals[layout.price],
        image: vals[layout.image],
        stock: vals[layout.stock],
      });
    });

    for (const r of rows) {
      const name = normalizeText(r.name);
      if (!name) continue;
      products += 1;

      let code = r.code ? String(r.code).trim() : '';
      if (!code) {
        const existingByName = await prisma.marketProduct.findFirst({
          where: { ownerStoreId: store.id, name, deletedAt: null },
          select: { code: true },
        });
        code = existingByName?.code || stableCode(store.code, name);
      }

      const cat = await prisma.marketCategory.findFirst();
      const categoryId = cat ? cat.id : (await prisma.marketCategory.create({ data: { name: 'Auto', slug: `auto-${Date.now()}` } })).id;
      const product = await prisma.marketProduct.upsert({
        where: { code },
        update: {
          name,
          brand: r.brand ? String(r.brand) : undefined,
          description: r.description ? String(r.description) : undefined,
          images: r.image ? [String(r.image)] : undefined,
        },
        create: {
          code,
          name,
          brand: r.brand ? String(r.brand) : null,
          description: r.description ? String(r.description) : null,
          images: r.image ? [String(r.image)] : [],
          ownerStoreId: store.id,
          categoryId,
          isActive: true,
        },
      });
      updated += 1;

      const priceNum = Number(r.price);
      const stockNum = Number(r.stock);
      const existingListing = await prisma.marketListing.findFirst({
        where: { productId: product.id, storeId: store.id, variantId: null },
        select: { id: true },
      });
      if (existingListing) {
        await prisma.marketListing.update({
          where: { id: existingListing.id },
          data: {
            price: Number.isFinite(priceNum) ? priceNum : undefined,
            inventoryQuantity: Number.isFinite(stockNum) ? stockNum : undefined,
          },
        });
      } else {
        await prisma.marketListing.create({
          data: {
            productId: product.id,
            storeId: store.id,
            variantId: null,
            price: Number.isFinite(priceNum) ? priceNum : 0,
            currency: 'IRR',
            status: 'ACTIVE',
            inventoryQuantity: Number.isFinite(stockNum) ? stockNum : 0,
            priceVerified: true,
          },
        });
      }
    }
  }

  return { stores, products, updated };
}
