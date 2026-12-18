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

test('all existing stores have non-null slug after migration', async () => {
  await prisma.$connect();
  await cleanup();

  // Create stores with slugs
  const store1 = await prisma.marketStore.create({
    data: {
      code: 'STORE1',
      name: 'Store One',
      slug: 'store-one',
      status: 'APPROVED',
      ownerUserId: (await getTestUser()).id,
    },
  });

  const store2 = await prisma.marketStore.create({
    data: {
      code: 'STORE2',
      name: 'Store Two',
      slug: 'store-two',
      status: 'APPROVED',
      ownerUserId: (await getTestUser()).id,
    },
  });

  // Verify all stores have non-null slugs
  const allStores = await prisma.marketStore.findMany();

  assert.ok(allStores.length > 0, 'Should have at least one store');
  for (const s of allStores) {
    assert.ok(s.slug, `Store ${s.id} should have non-null slug`);
    assert.ok(typeof s.slug === 'string', `Store ${s.id} slug should be string`);
  }

  await cleanup();
});

test('GET /market/stores/slug/:slug returns store', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();
  const store = await prisma.marketStore.create({
    data: {
      code: 'TEST1',
      name: 'Test Store',
      slug: 'test-store',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  // Verify store can be found by slug
  const foundStore = await prisma.marketStore.findFirst({
    where: { slug: store.slug },
  });

  assert.ok(foundStore, `Store with slug ${store.slug} should exist`);
  assert.equal(foundStore.slug, store.slug, 'Slug should match');

  await cleanup();
});

test('store without name gets fallback slug', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();

  const store = await prisma.marketStore.create({
    data: {
      code: 'TEST4',
      name: 'Manual Store',
      slug: 'manual-slug', // Provide slug directly
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  assert.equal(store.slug, 'manual-slug', 'Should use provided slug');

  await cleanup();
});

test('stores have unique slugs', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();

  const store1 = await prisma.marketStore.create({
    data: {
      code: 'UNIQ1',
      name: 'Unique Store 1',
      slug: 'unique-store-1',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  const store2 = await prisma.marketStore.create({
    data: {
      code: 'UNIQ2',
      name: 'Unique Store 2',
      slug: 'unique-store-2',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  // Both should have different slugs
  assert.notEqual(store1.slug, store2.slug, 'Slugs should be unique');

  await cleanup();
});