import ExcelJS from 'exceljs';
import prisma from '../../config/database.js';

const COLUMNS = ['productCode', 'name', 'brand', 'price', 'discountPercent', 'stock', 'isActive'];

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

export async function buildMultiStoreExport() {
  const stores = await prisma.marketStore.findMany({
    where: { status: 'APPROVED' },
    orderBy: { code: 'asc' },
  });

  const workbook = new ExcelJS.Workbook();

  for (const store of stores) {
    const products = await prisma.marketProduct.findMany({
      where: { ownerStoreId: store.id },
      orderBy: { code: 'asc' },
      include: { listings: true },
    });

    const sheetName = uniqueSheetName(workbook, safeSheetName(store.code, store.name));
    const worksheet = workbook.addWorksheet(sheetName);
    worksheet.getCell('A1').value = store.name;
    worksheet.getCell('B1').value = `STORE_ID=${store.code}`;

    const headerRow = worksheet.getRow(2);
    COLUMNS.forEach((column, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = column;
      cell.font = { bold: true };
    });

    let rowNumber = 3;
    for (const product of products) {
      const listing = (product.listings || []).find((item) => item.storeId === store.id) || (product.listings || [])[0];
      const row = worksheet.getRow(rowNumber);
      row.values = [
        product.code,
        product.name,
        product.brand,
        listing?.price != null ? Number(listing.price) : null,
        product.discountPercent != null ? Number(product.discountPercent) : 0,
        listing?.inventoryQuantity ?? 0,
        Boolean(product.isActive),
      ];
      rowNumber += 1;
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}