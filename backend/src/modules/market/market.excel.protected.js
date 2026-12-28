import ExcelJS from 'exceljs';
import prisma from '../../config/database.js';
import { getMarketSettings } from './market.settings.service.js';

async function getSheetPassword() {
  try {
    const settings = await getMarketSettings();
    if (settings && typeof settings['excel.sheet.password'] === 'string' && settings['excel.sheet.password'].length >= 4) {
      return settings['excel.sheet.password'];
    }
  } catch {
    // fall back
  }
  return process.env.MARKET_EXCEL_SHEET_PASSWORD || '09189244382yZ@';
}
// Exactly six columns, as required for the sellers workbook.
const COLUMNS = [
  { header: 'نام کالا', key: 'name', width: 30 },
  { header: 'برند', key: 'brand', width: 20 },
  { header: 'توضیحات تکمیلی', key: 'description', width: 40 },
  { header: 'قیمت', key: 'price', width: 14 },
  { header: 'عکس کالا', key: 'image', width: 30 },
  { header: 'تعداد موجود', key: 'stock', width: 14 },
];

function safeSheetName(value, fallback) {
  let name = String(value || fallback || 'Sheet').replace(/[\[\]:*?/\\]/g, '').trim();
  if (!name) name = fallback || 'Sheet';
  return name.slice(0, 31);
}

function uniqueSheetName(workbook, base) {
  let candidate = base;
  let index = 1;
  const existing = new Set(workbook.worksheets.map((sheet) => sheet.name));
  while (existing.has(candidate)) {
    const suffix = `_${index}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    index += 1;
  }
  return candidate;
}

export async function buildProtectedSellerExcel() {
  const stores = await prisma.marketStore.findMany({
    where: { status: 'APPROVED' },
    orderBy: { code: 'asc' },
  });

  const SHEET_PASSWORD = await getSheetPassword();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Handbook Tozi';
  workbook.created = new Date();

  for (const store of stores) {
    const products = await prisma.marketProduct.findMany({
      where: { ownerStoreId: store.id, deletedAt: null },
      orderBy: { code: 'asc' },
      include: { listings: true },
    });

    const sheetName = uniqueSheetName(workbook, safeSheetName(store.code, store.name));
    const worksheet = workbook.addWorksheet(sheetName);

    worksheet.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true };
    headerRow.alignment = { horizontal: 'right' };

    for (const product of products) {
      const listing = (product.listings || []).find((item) => item.storeId === store.id) || (product.listings || [])[0];
      worksheet.addRow({
        name: product.name,
        brand: product.brand || '',
        description: product.description || '',
        price: listing?.price != null ? Number(listing.price) : null,
        image: (Array.isArray(product.images) && product.images[0]) || product.imageUrl || '',
        stock: listing?.inventoryQuantity ?? 0,
      });
    }

    // Protect sheet with password (only SUPER_ADMIN can change it).
    await worksheet.protect(SHEET_PASSWORD, {
      selectLockedCells: false,
      selectUnlockedCells: false,
      formatCells: false,
      insertRows: false,
      deleteRows: false,
    });
  }

  // If no stores, create an empty sample sheet
  if (workbook.worksheets.length === 0) {
    const ws = workbook.addWorksheet('نمونه');
    ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    ws.addRow({ name: 'نمونه کالا', brand: 'برند', description: 'توضیحات', price: 100000, image: '', stock: 10 });
    await ws.protect(SHEET_PASSWORD, { selectLockedCells: false, selectUnlockedCells: false, insertRows: false, deleteRows: false });
  }

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  try {
    const existing = await prisma.marketExcelFile.findFirst({ orderBy: { createdAt: 'desc' } });
    if (existing) {
      await prisma.marketExcelFile.update({ where: { id: existing.id }, data: { fileName: 'market-sellers.xlsx', content: buffer } });
    } else {
      await prisma.marketExcelFile.create({ data: { fileName: 'market-sellers.xlsx', content: buffer } });
    }
  } catch (e) {
    // storage failure should not break generation
  }
  return buffer;
}
