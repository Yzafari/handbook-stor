import prisma from '../src/config/database.js';

async function main() {
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } })
    || await prisma.user.create({ data: { email: 'sample-owner@example.com', password: 'x', name: 'Sample Owner', role: 'SUPER_ADMIN' } });

  const category = await prisma.marketCategory.upsert({
    where: { slug: 'sample-category' },
    update: { name: 'تجهیزات شبکه برق', isActive: true },
    create: { name: 'تجهیزات شبکه برق', slug: 'sample-category', isActive: true },
  });

  const store = await prisma.marketStore.upsert({
    where: { code: 'SAMPLE-STORE' },
    update: { name: 'فروشگاه نمونه', status: 'APPROVED' },
    create: { code: 'SAMPLE-STORE', name: 'فروشگاه نمونه', slug: 'sample-store', status: 'APPROVED', ownerUserId: owner.id },
  });

  // Sample store products written to the database; the store reads from here, not from UI code.
  const samples = [
    { code: 'SMP-001', name: 'ترانسفورماتور توزیع 200KVA', brand: 'ایران ترانسفو', description: 'ترانسفورماتور روغنی توزیع فشار ضعیف', price: 185000000, stock: 4, image: 'photos/transformer.png' },
    { code: 'SMP-002', name: 'کابل خودنگهدار 3×70+54.6', brand: 'کابل البرز', description: 'کابل خودنگهدار فشار ضعیف', price: 420000, stock: 120, image: 'photos/cable.png' },
    { code: 'SMP-003', name: 'فیوز مینیاتوری 32A', brand: 'Schneider', description: 'کلید مینیاتوری تک‌فاز', price: 185000, stock: 60, image: 'photos/mcb.png' },
    { code: 'SMP-004', name: 'رله کنترل فاز', brand: 'Selec', description: 'رله کنترل فاز دیجیتال', price: 1250000, stock: 15, image: 'photos/phase_relay.png' },
    { code: 'SMP-005', name: 'کنتور سه‌فاز دیجیتال', brand: 'فراتب', description: 'کنتور هوشمند سه‌فاز', price: 6800000, stock: 8, image: 'photos/meter.png' },
    { code: 'SMP-006', name: 'پایه بتنی 9 متری', brand: 'پایه‌سازان', description: 'پایه بتنی گرد 9 متری', price: 3200000, stock: 20, image: 'photos/pole.png' },
  ];

  for (const s of samples) {
    const product = await prisma.marketProduct.upsert({
      where: { code: s.code },
      update: { name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
      create: { code: s.code, name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
    });
    const existingListing = await prisma.marketListing.findFirst({ where: { productId: product.id, storeId: store.id, variantId: null } });
    if (existingListing) {
      await prisma.marketListing.update({ where: { id: existingListing.id }, data: { price: s.price, inventoryQuantity: s.stock, status: 'ACTIVE', priceVerified: true, availability: 'IN_STOCK' } });
    } else {
      await prisma.marketListing.create({ data: { productId: product.id, storeId: store.id, price: s.price, currency: 'IRR', status: 'ACTIVE', inventoryQuantity: s.stock, priceVerified: true, availability: 'IN_STOCK' } });
    }
  }

  console.log('Sample store seeded.');
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
