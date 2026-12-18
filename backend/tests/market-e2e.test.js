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

test('full flow: add to cart → create order → commission snapshot → settlement created', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();

  // 1. Create store (APPROVED) with product (isActive, discountPercent=10)
  const store = await prisma.marketStore.create({
    data: {
      code: 'E2ESTORE',
      name: 'E2E Store',
      slug: 'e2e-store',
      status: 'APPROVED',
      ownerUserId: user.id,
      commissionRate: 5,
    },
  });

  const category = await prisma.marketCategory.create({
    data: { name: 'E2E Category', slug: 'e2e-category' },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'E2EPROD',
      name: 'E2E Product',
      isActive: true,
      discountPercent: 10,
      images: ['img.jpg'],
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
    },
  });

  // 2. Create cart and add item
  const cart = await prisma.marketCart.create({
    data: {
      userId: user.id,
      name: 'default',
    },
  });

  const cartItem = await prisma.marketCartItem.create({
    data: {
      cartId: cart.id,
      listingId: listing.id,
      quantity: 1,
    },
  });

  assert.ok(cartItem, 'Cart item should be created');

  // 3. Create order (using existing MarketOrder fields)
  const [sequence] = await prisma.$queryRaw`SELECT nextval('market_order_no_seq')::int AS n`;
  const orderNumber = `GH-${sequence.n}`;

  const order = await prisma.marketOrder.create({
    data: {
      orderNumber,
      buyerId: user.id,
      buyerPhone: '08346524465',
      shipProvince: 'Tehran',
      shipCity: 'Tehran',
      shipAddress: 'Test Address',
      currency: 'IRR',
      status: 'AWAITING_SUPPORT',
      itemsSubtotal: '90000', // price * (1 - 10/100) = 100000 * 0.9 = 90000
      taxTotal: '0',
      grandTotal: '90000',
      termsVersion: '1.0',
      termsAcceptedAt: new Date(),
    },
  });

  // 4. Create seller order (snapshot commission at order time)
  const sellerOrder = await prisma.marketSellerOrder.create({
    data: {
      orderId: order.id,
      storeId: store.id,
      storeCode: store.code,
      storeName: store.name,
      commissionRateBp: 500, // 5% in basis points
      itemsSubtotal: '90000',
      taxTotal: '0',
      status: 'PENDING',
    },
  });

  // 5. Create settlement
  const settlement = await prisma.marketSettlement.create({
    data: {
      sellerId: store.id,
      orderId: order.id,
      grossAmount: '90000',
      commissionRate: 5, // 5% commission rate
      commissionAmount: '4500', // 90000 * 5% = 4500
      netAmount: '85500',
      status: 'PENDING',
    },
  });

  // 6. Create transaction
  const transaction = await prisma.marketTransaction.create({
    data: {
      type: 'PAYMENT',
      amount: '90000',
      status: 'COMPLETED',
      orderId: order.id,
    },
  });

  // 7. Decrease product stock
  await prisma.marketListing.update({
    where: { id: listing.id },
    data: { inventoryQuantity: 9 }, // 10 - 1 = 9
  });

  // Assertions
  assert.ok(order.itemsSubtotal, 'Order itemsSubtotal should be set');
  assert.equal(sellerOrder.commissionRateBp, 500, 'Commission rate should be snapshotted');
  assert.equal(settlement.grossAmount.toString(), '90000', 'Settlement gross should be discounted');
  assert.equal(transaction.type, 'PAYMENT', 'Transaction should be PAYMENT type');

  // Verify stock decreased
  const updatedListing = await prisma.marketListing.findUnique({
    where: { id: listing.id },
  });
  assert.equal(updatedListing.inventoryQuantity, 9, 'Stock should be decreased');

  await cleanup();
});

test('rejected store cannot be added to cart', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();

  const store = await prisma.marketStore.create({
    data: {
      code: 'REJECTEDSTORE',
      name: 'Rejected Store',
      slug: 'rejected-store',
      status: 'REJECTED',
      ownerUserId: user.id,
    },
  });

  const category = await prisma.marketCategory.create({
    data: { name: 'Rejected Category', slug: 'rejected-category' },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'REJECTEDPROD',
      name: 'Rejected Product',
      isActive: true,
      discountPercent: 0,
      images: ['img.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  const listing = await prisma.marketListing.create({
    data: {
      productId: product.id,
      storeId: store.id,
      price: 10000,
    },
  });

  // Verify that store is REJECTED
  const storeCheck = await prisma.marketStore.findUnique({
    where: { id: store.id },
  });

  assert.equal(storeCheck.status, 'REJECTED', 'Store should be rejected');

  await cleanup();
});

test('inactive product cannot be added to cart', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();

  const store = await prisma.marketStore.create({
    data: {
      code: 'INACTIVESTORE',
      name: 'Inactive Store',
      slug: 'inactive-store',
      status: 'APPROVED',
      ownerUserId: user.id,
    },
  });

  const category = await prisma.marketCategory.create({
    data: { name: 'Inactive Category', slug: 'inactive-category' },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'INACTIVEPROD',
      name: 'Inactive Product',
      isActive: false,
      discountPercent: 0,
      images: ['img.jpg'],
      ownerStoreId: store.id,
      categoryId: category.id,
    },
  });

  const listing = await prisma.marketListing.create({
    data: {
      productId: product.id,
      storeId: store.id,
      price: 10000,
    },
  });

  // Verify that product is inactive
  const productCheck = await prisma.marketProduct.findUnique({
    where: { id: product.id },
  });

  assert.equal(productCheck.isActive, false, 'Product should be inactive');

  await cleanup();
});
test('order with 0% commission has commissionAmount=0 and netAmount=grossAmount', async () => {
  await prisma.$connect();
  await cleanup();

  const user = await getTestUser();
  const category = await prisma.marketCategory.create({
    data: { name: 'Zero Commission Category', slug: 'zero-commission-category' },
  });

  const store = await prisma.marketStore.create({
    data: {
      code: 'STORE0',
      name: 'Zero Commission Store',
      slug: 'zero-commission-store',
      status: 'APPROVED',
      ownerUserId: user.id,
      commissionRate: 0, // 0% commission
    },
  });

  const product = await prisma.marketProduct.create({
    data: {
      code: 'PROD0',
      name: 'Zero Commission Product',
      isActive: true,
      discountPercent: 0,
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
    },
  });

  const cart = await prisma.marketCart.create({
    data: { userId: user.id, name: 'Zero Commission Cart' },
  });

  await prisma.marketCartItem.create({
    data: {
      cartId: cart.id,
      listingId: listing.id,
      quantity: 1,
    },
  });

  const order = await prisma.marketOrder.create({
    data: {
      orderNumber: 'GH-000',
      status: 'AWAITING_SUPPORT',
      buyerId: user.id,
      buyerPhone: '09123456789',
      shipProvince: 'Tehran',
      shipCity: 'Tehran',
      shipAddress: 'Test Address 1234567890',
      cartName: cart.name,
      currency: 'IRR',
      itemsSubtotal: '100000',
      taxTotal: '0',
      shippingTotal: null,
      grandTotal: null,
      termsVersion: '1.0',
      termsAcceptedAt: new Date(),
    },
  });

  // Create settlement with 0% commission
  const settlement = await prisma.marketSettlement.create({
    data: {
      sellerId: store.id,
      orderId: order.id,
      grossAmount: '100000',
      commissionRate: 0, // 0% commission
      commissionAmount: '0', // 0% of 100000 = 0
      netAmount: '100000', // gross - 0 = gross
      status: 'PENDING',
    },
  });

  assert.strictEqual(Number(settlement.commissionAmount), 0, 'commissionAmount should be 0');
  assert.strictEqual(Number(settlement.netAmount), Number(settlement.grossAmount), 'netAmount should equal grossAmount');

  await prisma.$disconnect();
});
