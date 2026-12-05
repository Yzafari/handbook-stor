import prisma from '../src/config/database.js';

async function main() {
  // Remove dependent test records first so the script can be rerun safely.
  await prisma.marketListing.deleteMany({
    where: {
      OR: [
        { product: { code: 'TEST-001' } },
        { store: { code: 'TEST-STORE' } },
      ],
    },
  });
  await prisma.marketStore.deleteMany({ where: { code: 'TEST-STORE' } });
  await prisma.marketProduct.deleteMany({ where: { code: 'TEST-001' } });
  await prisma.marketCategory.deleteMany({ where: { name: 'Test Category' } });
  await prisma.marketManufacturer.deleteMany({ where: { name: 'Test Manufacturer' } });
  await prisma.user.deleteMany({ where: { email: 'owner@test.com' } });

  const user = await prisma.user.create({
    data: {
      name: 'Test Owner',
      role: 'USER',
      email: 'owner@test.com',
      password: 'hashedpassword',
    },
  });

  const category = await prisma.marketCategory.create({
    data: {
      name: 'Test Category',
      isActive: true,
    },
  });

  const manufacturer = await prisma.marketManufacturer.create({
    data: {
      name: 'Test Manufacturer',
    },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'TEST-001',
      name: 'Test Product',
      description: 'This is a test product for the market',
      categoryId: category.id,
      manufacturerId: manufacturer.id,
      isActive: true,
    },
  });

  const store = await prisma.marketStore.create({
    data: {
      code: 'TEST-STORE',
      name: 'Test Store',
      ownerUserId: user.id,
      status: 'APPROVED',
      financialStatus: 'ACTIVE',
    },
  });

  await prisma.marketListing.create({
    data: {
      productId: product.id,
      storeId: store.id,
      price: 1500000,
      currency: 'IRR',
      priceVerified: true,
      status: 'ACTIVE',
      availability: 'IN_STOCK',
    },
  });

  console.log('Market test data seeded successfully.');
}

main()
  .catch((error) => {
    console.error('Failed to seed market test data:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
