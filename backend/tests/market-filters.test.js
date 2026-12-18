import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ log: ['error'] });

async function getTestUser() {
  let user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!user) {
    user = await prisma.user.findFirst();
  }
  return user;
}

async function cleanup() {
  await prisma.marketTransaction.deleteMany({});
  await prisma.marketSettlement.deleteMany({});
  await prisma.marketOrderItem.deleteMany({});
  await prisma.marketSellerOrder.deleteMany({});
  await prisma.marketOrder.deleteMany({});
  await prisma.marketCartItem.deleteMany({});
  await prisma.marketCart.deleteMany({});
  await prisma.marketListing.deleteMany({});
  await prisma.marketProduct.deleteMany({});
  await prisma.marketStore.deleteMany({});
  await prisma.marketCategory.deleteMany({});
}

async function setupTestData(user) {
  await cleanup();
  await prisma.$connect();

  const store = await prisma.marketStore.create({
    data: {
      code: 'STORE1',
      name: 'Test Store',
      slug: 'test-store',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  const category = await prisma.marketCategory.create({
    data: { name: 'Test Category', slug: 'test-category' },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD1',
      name: 'Product Full Price',
      isActive: true,
      discountPercent: 0,
      isFeatured: false,
      isPromoted: false,
      images: ['img1.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD2',
      name: 'Product 20% off',
      isActive: true,
      discountPercent: 20,
      isFeatured: false,
      isPromoted: false,
      images: ['img2.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD3',
      name: 'Product 50% off',
      isActive: true,
      discountPercent: 50,
      isFeatured: true,
      isPromoted: false,
      images: ['img3.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD4',
      name: 'Product Featured only',
      isActive: true,
      discountPercent: 0,
      isFeatured: true,
      isPromoted: false,
      images: ['img4.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD5',
      name: 'Product Promoted only',
      isActive: true,
      discountPercent: 0,
      isFeatured: false,
      isPromoted: true,
      images: ['img5.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  return { store, category };
}

test('discountMin filter returns only products with discount >= X', async () => {
  const user = await getTestUser();
  const { category } = await setupTestData(user);

  const results = await prisma.marketProduct.findMany({
    where: {
      isActive: true,
      discountPercent: { gte: 20 },
    },
  });

  assert.ok(results.length >= 2, 'Should find products with discount >= 20');
  for (const p of results) {
    assert.ok(Number(p.discountPercent) >= 20, `Product ${p.name} should have discount >= 20`);
  }

  await cleanup();
});

test('isFeatured=true returns only featured products', async () => {
  const user = await getTestUser();
  await setupTestData(user);

  const results = await prisma.marketProduct.findMany({
    where: {
      isActive: true,
      isFeatured: true,
    },
  });

  assert.ok(results.length >= 1, 'Should find featured products');
  for (const p of results) {
    assert.ok(p.isFeatured, `Product ${p.name} should be featured`);
  }

  await cleanup();
});

test('isPromoted=true returns only promoted products', async () => {
  const user = await getTestUser();
  await setupTestData(user);

  const results = await prisma.marketProduct.findMany({
    where: {
      isActive: true,
      isPromoted: true,
    },
  });

  assert.ok(results.length >= 1, 'Should find promoted products');
  for (const p of results) {
    assert.ok(p.isPromoted, `Product ${p.name} should be promoted`);
  }

  await cleanup();
});

test('storeName filter matches partial store name', async () => {
  const user = await getTestUser();
  await cleanup();

  const store2 = await prisma.marketStore.create({
    data: {
      code: 'STORE2',
      name: 'Another Store',
      slug: 'another-store',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  const category = await prisma.marketCategory.create({
    data: { name: 'Test Category', slug: 'test-category' },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'PROD_S2',
      name: 'Product from Another',
      isActive: true,
      discountPercent: 0,
      images: ['img.jpg'],
      ownerStoreId: store2.id,
      categoryId: category.id,
    },
  });

  const listing = await prisma.marketListing.create({
    data: { productId: product.id, storeId: store2.id, price: 10000 },
  });

  const results = await prisma.marketProduct.findMany({
    where: {
      listings: { some: { store: { name: { contains: 'Another' } } } },
    },
    include: { listings: true },
  });

  assert.ok(results.length >= 1, 'Should find products from store with partial name match');

  await cleanup();
});

test('combined filters (discountMin + storeName + isFeatured) work', async () => {
  const user = await getTestUser();
  await cleanup();

  const store = await prisma.marketStore.create({
    data: {
      code: 'STORE3',
      name: 'Test Store Combined',
      slug: 'test-store-combined',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  const cat = await prisma.marketCategory.create({
    data: { name: 'Combined Category', slug: 'combined-category' },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD_C1',
      name: 'Full Price Featured',
      isActive: true,
      discountPercent: 0,
      isFeatured: true,
      isPromoted: false,
      images: ['img1.jpg'],
      ownerStoreId: store.id,
      categoryId: cat.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD_C2',
      name: 'Discounted Non-Featured',
      isActive: true,
      discountPercent: 30,
      isFeatured: false,
      isPromoted: false,
      images: ['img2.jpg'],
      ownerStoreId: store.id,
      categoryId: cat.id,
    },
  });

  await prisma.marketProduct.create({
    data: {
      code: 'PROD_C3',
      name: 'Featured with Discount',
      isActive: true,
      discountPercent: 15,
      isFeatured: true,
      isPromoted: false,
      images: ['img3.jpg'],
      ownerStoreId: store.id,
      categoryId: cat.id,
    },
  });

  const results = await prisma.marketProduct.findMany({
    where: {
      isActive: true,
      discountPercent: { gte: 10 },
      isFeatured: true,
    },
  });

  assert.ok(results.length >= 1, 'Combined filters should return at least one result');
  for (const p of results) {
    assert.ok(p.isFeatured, `Product ${p.name} should be featured`);
    assert.ok(Number(p.discountPercent) >= 10, `Product ${p.name} should have discount >= 10`);
  }

  await cleanup();
});
test('combined filters: discountMin + isFeatured + storeName returns intersection', async () => {
  const user = await getTestUser();
  await cleanup();

  const store1 = await prisma.marketStore.create({
    data: { code: 'STORE1', name: 'Alpha Store', slug: 'alpha-store', status: 'APPROVED', ownerUserId: user.id },
  });

  const store2 = await prisma.marketStore.create({
    data: { code: 'STORE2', name: 'Beta Store', slug: 'beta-store', status: 'APPROVED', ownerUserId: user.id },
  });

  const cat = await prisma.marketCategory.create({ data: { name: 'Intersection Category', slug: 'intersection-category' } });

  // Product 1: store1, discount=20, featured=true
  const p1 = await prisma.marketProduct.create({
    data: { code: 'P1', name: 'P1', isActive: true, discountPercent: 20, isFeatured: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store1.id, categoryId: cat.id },
  });
  await prisma.marketListing.create({ data: { productId: p1.id, storeId: store1.id, price: 10000 } });

  // Product 2: store1, discount=30, featured=false
  const p2 = await prisma.marketProduct.create({
    data: { code: 'P2', name: 'P2', isActive: true, discountPercent: 30, isFeatured: false, isPromoted: false, images: ['img.jpg'], ownerStoreId: store1.id, categoryId: cat.id },
  });
  await prisma.marketListing.create({ data: { productId: p2.id, storeId: store1.id, price: 10000 } });

  // Product 3: store2, discount=15, featured=true
  const p3 = await prisma.marketProduct.create({
    data: { code: 'P3', name: 'P3', isActive: true, discountPercent: 15, isFeatured: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store2.id, categoryId: cat.id },
  });
  await prisma.marketListing.create({ data: { productId: p3.id, storeId: store2.id, price: 10000 } });

  // Product 4: store1, discount=5, featured=true
  const p4 = await prisma.marketProduct.create({
    data: { code: 'P4', name: 'P4', isActive: true, discountPercent: 5, isFeatured: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store1.id, categoryId: cat.id },
  });
  await prisma.marketListing.create({ data: { productId: p4.id, storeId: store1.id, price: 10000 } });

  // Product 5: store2, discount=25, featured=true
  const p5 = await prisma.marketProduct.create({
    data: { code: 'P5', name: 'P5', isActive: true, discountPercent: 25, isFeatured: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store2.id, categoryId: cat.id },
  });
  await prisma.marketListing.create({ data: { productId: p5.id, storeId: store2.id, price: 10000 } });

  // Query with all 3 filters: discountMin=10, isFeatured=true, storeName='Alpha'
  const results = await prisma.marketProduct.findMany({
    where: {
      isActive: true,
      discountPercent: { gte: 10 },
      isFeatured: true,
      listings: { some: { store: { name: { contains: 'Alpha' } } } },
    },
  });

  assert.ok(results.length >= 1, 'Should return at least one product matching all criteria');
  for (const p of results) {
    assert.ok(Number(p.discountPercent) >= 10, 'Product should have discount >= 10');
    assert.ok(p.isFeatured, 'Product should be featured');
  }
  // Only P1 matches: store1, discount=20, featured=true
  assert.strictEqual(results.length, 1, 'Only one product should match all criteria');

  await cleanup();
});
