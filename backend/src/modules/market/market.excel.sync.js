import ExcelJS from 'exceljs';
import prisma from '../../config/database.js';

export async function syncStoredExcelToShop() {
  const stored = await prisma.marketExcelFile.findFirst({ orderBy: { createdAt: 'desc' } });
  if (!stored || !stored.content) return { stores: 0, products: 0, updated: 0 };

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(stored.content);

  let stores = 0;
  let products = 0;
  let updated = 0;

  for (const worksheet of workbook.worksheets) {
    const store = await prisma.marketStore.findFirst({ where: { code: worksheet.name } });
    if (!store) continue;
    stores += 1;

    const rows = [];
    worksheet.eachRow((row, idx) => {
      if (idx === 1) return; // header
      const vals = row.values || [];
      rows.push({
        code: vals[1],
        name: vals[2],
        brand: vals[3],
        description: vals[4],
        price: vals[5],
        image: vals[6],
        stock: vals[7],
      });
    });

    for (const r of rows) {
      if (!r.name) continue;
      products += 1;
      const code = r.code ? String(r.code) : `EXCEL-${store.code}-${String(r.name).slice(0, 20)}`;
      const cat = await prisma.marketCategory.findFirst();
      const categoryId = cat ? cat.id : (await prisma.marketCategory.create({ data: { name: 'Auto', slug: `auto-${Date.now()}` } })).id;
      const product = await prisma.marketProduct.upsert({
        where: { code },
        update: {
          name: String(r.name),
          brand: r.brand ? String(r.brand) : undefined,
          description: r.description ? String(r.description) : undefined,
          images: r.image ? [String(r.image)] : undefined,
        },
        create: {
          code,
          name: String(r.name),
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
      await prisma.marketListing.upsert({
        where: { productId_storeId: { productId: product.id, storeId: store.id } },
        update: {
          price: Number.isFinite(priceNum) ? priceNum : undefined,
          inventoryQuantity: Number.isFinite(stockNum) ? stockNum : undefined,
        },
        create: {
          productId: product.id,
          storeId: store.id,
          price: Number.isFinite(priceNum) ? priceNum : 0,
          currency: 'IRR',
          status: 'ACTIVE',
          inventoryQuantity: Number.isFinite(stockNum) ? stockNum : 0,
          priceVerified: true,
        },
      });
    }
  }

  return { stores, products, updated };
}