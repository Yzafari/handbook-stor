import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';
import { createPurchaseRequest } from '../src/modules/market/market.orders.service.js';

async function getTestUser() {
  let user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!user) {
    user = await prisma.user.findFirst();
  }
  // Keep the test buyer inside the trial window regardless of how old the
  // seeded admin account is.
  user = await prisma.user.update({
    where: { id: user.id },
    data: { createdAt: new Date() },
  });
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

// Helper: create a store with a product via Prisma (setup only)
async function setupStoreProduct(user) {
  let category = await prisma.marketCategory.findFirst();
  if (!category) {
    category = await prisma.marketCategory.create({
      data: { name: 'Test Category', slug: 'test-category', isActive: true },
    });
  }

  const store = await prisma.marketStore.create({
    data: {
      code: 'DISCOUNTSTORE',
      name: 'Discount Test Store',
      slug: 'discount-test-store',
      status: 'APPROVED',
      financialStatus: 'ACTIVE',
      ownerUserId: user.id,
      commissionRate: 10,
    },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'DISCOUNTPROD',
      name: 'Discount Test Product',
      isActive: true,
      discountPercent: 20,
      images: ['test.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  const listing = await prisma.marketListing.create({
    data: {
      productId: product.id,
      storeId: store.id,
      price: 100000,
      inventoryQuantity: 10,
      priceVerified: true,
      status: 'ACTIVE',
      discountPercent: 20,
    },
  });

  return { store, product, listing };
}

// Helper: create cart and cart item via Prisma (setup only)
async function setupCart(user, listing) {
  const cart = await prisma.marketCart.create({
    data: { userId: user.id, name: 'Test Cart' },
  });

  await prisma.marketCartItem.create({
    data: {
      cartId: cart.id,
      listingId: listing.id,
      quantity: 1,
    },
  });

  return cart;
}

function createTestUser(user) {
  return {
    id: user.id,
    role: user.role,
    isActive: true,
    tokenVersion: 0,
  };
}

describe('discount: createPurchaseRequest service via real service call', () => {
  beforeEach(async () => {
    await cleanup();
  });

  afterEach(async () => {
    await prisma.$disconnect();
  });

  it('creates order with discounted itemsSubtotal via createPurchaseRequest service', async () => {
    await prisma.$connect();

    const user = await getTestUser();
    const { store, product, listing } = await setupStoreProduct(user);
    const cart = await setupCart(user, listing);

    // Call the real createPurchaseRequest service
    const order = await createPurchaseRequest(
      createTestUser(user),
      {
        acceptTerms: true,
        phone: '09123456789',
        cartId: cart.id,
        shipProvince: 'Tehran',
        shipCity: 'Tehran',
        shipAddress: 'Test Address 1234567890',
        companyName: null,
        buyerNote: null,
      }
    );

    // Verify discount was applied: price 100000 * (1 - 20/100) * 1 = 80000
    assert.strictEqual(Number(order.itemsSubtotal), 80000, 'itemsSubtotal should reflect 20% discount');
    assert.strictEqual(order.status, 'AWAITING_SUPPORT', 'Order should be AWAITING_SUPPORT');
  });

  it('creates order with no discount (discountPercent=0) via createPurchaseRequest service', async () => {
    await prisma.$connect();

    const user = await getTestUser();
    const { store, product, listing } = await setupStoreProduct(user);
    // Override discount to 0 (product + listing, since service uses listing.discountPercent)
    await prisma.marketProduct.update({
      where: { id: product.id },
      data: { discountPercent: 0 },
    });
    await prisma.marketListing.update({
      where: { id: listing.id },
      data: { discountPercent: 0 },
    });
    const cart = await setupCart(user, listing);

    // Call the real createPurchaseRequest service
    const order = await createPurchaseRequest(
      createTestUser(user),
      {
        acceptTerms: true,
        phone: '09123456789',
        cartId: cart.id,
        shipProvince: 'Tehran',
        shipCity: 'Tehran',
        shipAddress: 'Test Address 1234567890',
        companyName: null,
        buyerNote: null,
      }
    );

    // No discount: itemsSubtotal should reflect price without discount
    assert.ok(Number(order.itemsSubtotal) > 0, 'itemsSubtotal should be positive');
  });

  it('creates order and settlement with discounted grossAmount via createPurchaseRequest service', async () => {
    await prisma.$connect();

    const user = await getTestUser();
    const { store, product, listing } = await setupStoreProduct(user);
    const cart = await setupCart(user, listing);

    // Call the real createPurchaseRequest service
    const order = await createPurchaseRequest(
      createTestUser(user),
      {
        acceptTerms: true,
        phone: '09123456789',
        cartId: cart.id,
        shipProvince: 'Tehran',
        shipCity: 'Tehran',
        shipAddress: 'Test Address 1234567890',
        companyName: null,
        buyerNote: null,
      }
    );

    // Verify order itemsSubtotal reflects the 20% discount: 100000 * (1-0.2) * 1 = 80000
    assert.strictEqual(Number(order.itemsSubtotal), 80000, 'itemsSubtotal should be 80000 with 20% discount');

    // Settlement is created internally by createPurchaseRequest — verify it
    const settlements = await prisma.marketSettlement.findMany({
      where: { orderId: order.id },
    });
    assert.strictEqual(settlements.length, 1, 'EXACTLY one settlement must be created per seller group');
    const settlement = settlements[0];
    assert.strictEqual(Number(settlement.grossAmount), 80000, 'settlement.grossAmount must equal discounted total');
    assert.strictEqual(Number(settlement.commissionRate), 10, 'settlement.commissionRate must be snapshotted from store');
    assert.strictEqual(Number(settlement.commissionAmount), 8000, 'settlement.commissionAmount must be 10% of 80000');
    assert.strictEqual(Number(settlement.netAmount), 72000, 'settlement.netAmount must be 80000 - 8000');
    assert.strictEqual(settlement.status, 'PENDING', 'settlement must start as PENDING');

    // Transaction is created internally by createPurchaseRequest — verify it
    const txs = await prisma.marketTransaction.findMany({
      where: { orderId: order.id },
    });
    assert.ok(txs.length >= 1, 'at least one MarketTransaction must be created');
    const paymentTx = txs.find((t) => t.type === 'PAYMENT');
    assert.ok(paymentTx, 'a PAYMENT transaction must exist for this order');
    assert.strictEqual(Number(paymentTx.amount), 80000, 'payment amount must equal order total');

    // Stock decrement
    const productAfter = await prisma.marketProduct.findUnique({ where: { id: product.id } });
    // listing inventory decremented (product.stock not tracked; listing is)
    const listingAfter = await prisma.marketListing.findUnique({ where: { id: listing.id } });
    assert.strictEqual(listingAfter.inventoryQuantity, 9, 'stock must decrement by 1');
  });
});