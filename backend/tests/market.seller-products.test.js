import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const calls = {};
const state = {
  store: { id: 'store-1', code: 'S1', name: 'فروشگاه تست' },
  category: { id: 'cat-1', isActive: true },
  listing: null,
  listings: [],
  count: 0,
  fullListing: null,
};

const prisma = {
  marketStore: {
    findFirst: async (args) => {
      calls.storeFind = args;
      return state.store;
    },
  },
  marketCategory: {
    findUnique: async (args) => {
      calls.categoryFind = args;
      return state.category;
    },
  },
  marketProduct: {
    create: async (args) => {
      calls.productCreate = args;
      return { id: 'prod-1', code: 'SEL-TEST' };
    },
    update: async (args) => {
      calls.productUpdate = args;
      return { id: args.where.id };
    },
  },
  marketListing: {
    findFirst: async (args) => {
      calls.listingFindFirst = args;
      return state.listing;
    },
    findMany: async (args) => {
      calls.listingFindMany = args;
      return state.listings;
    },
    count: async (args) => {
      calls.listingCount = args;
      return state.count;
    },
    create: async (args) => {
      calls.listingCreate = args;
      return { id: 'listing-1' };
    },
    update: async (args) => {
      calls.listingUpdate = args;
      return { id: args.where.id };
    },
    findUnique: async (args) => {
      calls.listingFindUnique = args;
      return state.fullListing;
    },
  },
  marketPriceHistory: {
    create: async (args) => {
      calls.priceHistory = args;
      return {};
    },
  },
  marketAuditLog: {
    create: async (args) => {
      calls.audit = args;
      return {};
    },
  },
  $transaction: async (fn) => fn(prisma),
};

mock.module('../src/config/database.js', {
  defaultExport: prisma,
  namedExports: { prisma },
});

process.env.SELLER_PRODUCTS_SOFT_DELETE_ENABLED = 'true';
const {
  listSellerProducts,
  getSellerProduct,
  createSellerProduct,
  updateSellerProduct,
  deleteSellerProduct,
  sellerProductWhere,
} = await import('../src/modules/market/market.seller-products.service.js');
const {
  createSellerProductSchema,
  updateSellerProductSchema,
} = await import('../src/modules/market/market.seller-products.validators.js');

const now = new Date('2026-12-16T10:00:00.000Z');

function makeFullListing() {
  return {
    id: 'listing-1',
    productId: 'prod-1',
    storeId: 'store-1',
    price: 150000,
    currency: 'IRR',
    priceVerified: true,
    lastPriceUpdate: null,
    availability: 'IN_STOCK',
    inventoryQuantity: 5,
    minOrderQuantity: 2,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    store: { id: 'store-1', code: 'S1', name: 'فروشگاه تست' },
    product: {
      id: 'prod-1',
      code: 'SEL-TEST',
      name: 'کابل تست',
      description: null,
      images: [],
      brand: null,
      categoryId: 'cat-1',
      ownerStoreId: 'store-1',
      isActive: true,
      deletedAt: null,
      category: { id: 'cat-1', name: 'کابل' },
    },
    priceHistory: [],
  };
}

function reset() {
  for (const key of Object.keys(calls)) delete calls[key];
  state.store = { id: 'store-1', code: 'S1', name: 'فروشگاه تست' };
  state.category = { id: 'cat-1', isActive: true };
  state.listing = null;
  state.listings = [];
  state.count = 0;
  state.fullListing = null;
  process.env.SELLER_PRODUCTS_SOFT_DELETE_ENABLED = 'true';
}

test('default list returns only active products; includeDeleted returns all', async () => {
  reset();
  await listSellerProducts('user-1', { page: 1, limit: 20 });
  assert.equal(calls.listingFindMany.where.storeId, 'store-1');
  assert.equal(calls.listingFindMany.where.product.deletedAt, null);
  assert.equal(calls.listingFindMany.where.product.isActive, true);

  await listSellerProducts('user-1', { includeDeleted: 'true' });
  assert.deepEqual(calls.listingFindMany.where.product, {});
  assert.equal(calls.listingFindMany.where.storeId, 'store-1');
});

test('sellerProductWhere without soft-delete flag uses isActive only', () => {
  reset();
  process.env.SELLER_PRODUCTS_SOFT_DELETE_ENABLED = 'false';
  const where = sellerProductWhere('store-1', {});
  assert.deepEqual(where.product, { isActive: true });
});

test('members of the store are allowed through the ownership query', async () => {
  reset();
  await listSellerProducts('member-user', {});
  const or = calls.storeFind.where.OR;
  assert.ok(or.some((clause) => clause.ownerUserId === 'member-user'));
  assert.ok(or.some((clause) => JSON.stringify(clause).includes('members')));
});

test('create requires an approved store and records product, listing, price history and audit', async () => {
  reset();
  state.fullListing = makeFullListing();

  const result = await createSellerProduct('user-1', {
    name: 'کابل تست',
    price: 150000,
    categoryId: 'cat-1',
    availability: 'IN_STOCK',
    inventoryQuantity: 5,
    minOrderQuantity: 2,
  });

  assert.equal(calls.productCreate.data.ownerStoreId, 'store-1');
  assert.equal(calls.listingCreate.data.storeId, 'store-1');
  assert.equal(calls.listingCreate.data.price, '150000');
  assert.equal(calls.listingCreate.data.minOrderQuantity, 2);
  assert.equal(calls.listingCreate.data.status, 'ACTIVE');
  assert.equal(calls.priceHistory.data.source, 'SELLER_PRODUCT');
  assert.equal(calls.audit.data.action, 'SELLER_PRODUCT_CREATED');
  assert.equal(result.id, 'listing-1');
  assert.equal(result.minOrderQuantity, 2);
});

test('a non-seller or non-member gets 403 NOT_A_SELLER', async () => {
  reset();
  state.store = null;
  await assert.rejects(
    () => createSellerProduct('stranger', { name: 'کابل', price: 1000, categoryId: 'cat-1', availability: 'IN_STOCK' }),
    (error) => error.status === 403 && error.code === 'NOT_A_SELLER',
  );
  await assert.rejects(
    () => updateSellerProduct('stranger', 'listing-1', { name: 'تغییر' }),
    (error) => error.status === 403 && error.code === 'NOT_A_SELLER',
  );
  await assert.rejects(
    () => deleteSellerProduct('stranger', 'listing-1'),
    (error) => error.status === 403 && error.code === 'NOT_A_SELLER',
  );
});

test('updating or deleting another store product returns 404 or 403', async () => {
  reset();
  state.listing = null;
  await assert.rejects(
    () => updateSellerProduct('user-1', 'listing-1', { name: 'تغییر' }),
    (error) => error.status === 404 && error.code === 'SELLER_PRODUCT_NOT_FOUND',
  );
  await assert.rejects(
    () => getSellerProduct('user-1', 'listing-1'),
    (error) => error.status === 404,
  );

  state.listing = {
    id: 'listing-1',
    storeId: 'store-1',
    price: 150000,
    availability: 'IN_STOCK',
    inventoryQuantity: 5,
    product: { id: 'prod-1', ownerStoreId: 'other-store', name: 'کابل', isActive: true },
  };
  await assert.rejects(
    () => deleteSellerProduct('user-1', 'listing-1'),
    (error) => error.status === 403 && error.code === 'FORBIDDEN',
  );
});

test('update changes listing fields, records price history and audit', async () => {
  reset();
  state.listing = {
    id: 'listing-1',
    storeId: 'store-1',
    price: 150000,
    availability: 'IN_STOCK',
    inventoryQuantity: 5,
    product: { id: 'prod-1', ownerStoreId: 'store-1', name: 'کابل تست' },
  };
  state.fullListing = makeFullListing();

  const result = await updateSellerProduct('user-1', 'listing-1', {
    price: 200000,
    availability: 'OUT_OF_STOCK',
  });

  assert.equal(calls.listingUpdate.data.price, '200000');
  assert.equal(calls.listingUpdate.data.status, 'UNAVAILABLE');
  assert.equal(calls.listingUpdate.data.availability, 'OUT_OF_STOCK');
  assert.equal(calls.priceHistory.data.oldPrice, 150000);
  assert.equal(calls.priceHistory.data.newPrice, '200000');
  assert.equal(calls.audit.data.action, 'SELLER_PRODUCT_UPDATED');
  assert.equal(result.id, 'listing-1');
});

test('delete is a soft delete (deletedAt + isActive false + listing INACTIVE)', async () => {
  reset();
  state.listing = {
    id: 'listing-1',
    storeId: 'store-1',
    price: 150000,
    availability: 'IN_STOCK',
    inventoryQuantity: 5,
    product: { id: 'prod-1', ownerStoreId: 'store-1', name: 'کابل تست', isActive: true },
  };

  const result = await deleteSellerProduct('user-1', 'listing-1');

  assert.equal(calls.productUpdate.data.isActive, false);
  assert.ok(calls.productUpdate.data.deletedAt instanceof Date);
  assert.equal(calls.listingUpdate.data.status, 'INACTIVE');
  assert.equal(calls.audit.data.action, 'SELLER_PRODUCT_DELETED');
  assert.ok(result.deletedAt instanceof Date);
  assert.equal(result.isActive, false);
});

test('validators require create fields and reject empty update', () => {
  assert.equal(
    createSellerProductSchema.safeParse({
      name: 'کابل تست',
      price: '150000',
      categoryId: 'cat-1',
      availability: 'IN_STOCK',
    }).success,
    true,
  );
  assert.equal(createSellerProductSchema.safeParse({ name: 'کابل' }).success, false);
  assert.equal(updateSellerProductSchema.safeParse({}).success, false);
  assert.equal(updateSellerProductSchema.safeParse({ availability: 'IN_STOCK' }).success, true);
});
