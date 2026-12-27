import prisma from '../src/config/database.js';

async function main() {
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } })
    || await prisma.user.create({ data: { email: 'sample-owner@example.com', password: 'x', name: 'Sample Owner', role: 'SUPER_ADMIN' } });

  const category = await prisma.marketCategory.upsert({
    where: { slug: 'sample-category' },
    update: {},
    create: { name: 'Sample Category', slug: 'sample-category', isActive: true },
  });

  const store = await prisma.marketStore.upsert({
    where: { code: 'SAMPLE-STORE' },
    update: { status: 'APPROVED' },
    create: { code: 'SAMPLE-STORE', name: 'Sample Store', slug: 'sample-store', status: 'APPROVED', ownerUserId: owner.id },
  });

  const samples = [
    { code: 'SMP-001', name: 'کابل شبکه Cat6', brand: 'BrandA', description: 'کابل شبکه کت ۶', price: 120000, stock: 50, image: 'img1.jpg' },
    { code: 'SMP-002', name: 'سوئیچ 24 پورت', brand: 'BrandB', description: 'سوئیچ گیگابیت', price: 4500000, stock: 10, image: 'img2.jpg' },
    { code: 'SMP-003', name: 'پچ کورد 2 متر', brand: 'BrandC', description: 'پچ کورد', price: 35000, stock: 200, image: 'img3.jpg' },
    { code: 'SMP-004', name: 'پریز شبکه RJ45', brand: 'BrandD', description: 'پریز شبکه', price: 15000, stock: 500, image: 'img4.jpg' },
    { code: 'SMP-005', name: 'پنل پچ 24 پورت', brand: 'BrandE', description: 'پنل پچ', price: 320000, stock: 25, image: 'img5.jpg' },
    { code: 'SMP-006', name: 'رک 12 یونیت', brand: 'BrandF', description: 'رک دیواری', price: 2800000, stock: 5, image: 'img6.jpg' },
  ];

  for (const s of samples) {
    const product = await prisma.marketProduct.upsert({
      where: { code: s.code },
      update: { name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
      create: { code: s.code, name: s.name, brand: s.brand, description: s.description, images: [s.image], ownerStoreId: store.id, categoryId: category.id, isActive: true },
    });
    await prisma.marketListing.upsert({
      where: { productId_storeId: { productId: product.id, storeId: store.id } },
      update: { price: s.price, inventoryQuantity: s.stock, status: 'ACTIVE' },
      create: { productId: product.id, storeId: store.id, price: s.price, currency: 'IRR', status: 'ACTIVE', inventoryQuantity: s.stock, priceVerified: true },
    });
  }

  console.log('Sample store seeded.');
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });