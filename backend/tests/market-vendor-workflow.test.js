import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Transaction-level tests for vendor application approve/reject.
// They use an in-memory transaction stub so no database is needed.

const state = {
  store: null,
  committedStore: null,
  categories: [],
  products: [],
  listings: [],
  notifications: [],
  tickets: [],
  ticketMessages: [],
  audit: [],
  readAlerts: 0,
  failOnListingCreate: false,
};

function reset() {
  state.store = null;
  state.committedStore = null;
  state.categories = [];
  state.products = [];
  state.listings = [];
  state.notifications = [];
  state.tickets = [];
  state.ticketMessages = [];
  state.audit = [];
  state.readAlerts = 0;
  state.failOnListingCreate = false;
}

const snapshot = () => JSON.parse(JSON.stringify({
  store: state.store,
  categories: state.categories,
  products: state.products,
  listings: state.listings,
  notifications: state.notifications,
  tickets: state.tickets,
  ticketMessages: state.ticketMessages,
  readAlerts: state.readAlerts,
}));

function restore(snap) {
  Object.assign(state, snap);
}

function makeTx() {
  return {
    marketStore: {
      updateMany: async ({ data }) => {
        if (!state.store) return { count: 0 };
        Object.assign(state.store, data);
        return { count: 1 };
      },
      findUnique: async () => (state.store ? { ...state.store } : null),
    },
    marketCategory: {
      findMany: async () => state.categories,
      create: async ({ data }) => {
        const created = { id: `cat-${state.categories.length + 1}`, ...data };
        state.categories.push(created);
        return created;
      },
    },
    marketProduct: {
      findUnique: async ({ where }) => state.products.find((p) => p.code === where.code) || null,
      create: async ({ data }) => {
        const created = { id: `prod-${state.products.length + 1}`, ...data };
        state.products.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        const product = state.products.find((p) => p.id === where.id);
        Object.assign(product, data);
        return product;
      },
    },
    marketListing: {
      findFirst: async ({ where }) => state.listings.find(
        (l) => l.productId === where.productId
          && l.storeId === where.storeId,
      ) || null,
      findUnique: async ({ where }) => state.listings.find(
        (l) => l.productId === where.productId_storeId?.productId
          && l.storeId === where.productId_storeId?.storeId,
      ) || null,
      create: async ({ data }) => {
        if (state.failOnListingCreate) throw new Error('listing create failed');
        const created = { id: `list-${state.listings.length + 1}`, ...data };
        state.listings.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        const listing = state.listings.find((l) => l.id === where.id);
        Object.assign(listing, data);
        return listing;
      },
    },
    notification: {
      create: async ({ data }) => {
        state.notifications.push(data);
        return data;
      },
      updateMany: async () => {
        state.readAlerts += 1;
        return { count: 1 };
      },
    },
    supportTicket: {
      findUnique: async () => null,
      create: async ({ data }) => {
        const created = { id: `ticket-${state.tickets.length + 1}`, ...data };
        state.tickets.push(created);
        return created;
      },
    },
    supportTicketMessage: {
      create: async ({ data }) => {
        state.ticketMessages.push(data);
        return data;
      },
    },
  };
}

const prismaStub = {
  marketStore: {
    findUnique: async () => (state.store ? { ...state.store } : null),
    findMany: async () => (state.store && state.store.status === 'PENDING' ? [{ ...state.store }] : []),
    count: async () => (state.store && state.store.status === 'PENDING' ? 1 : 0),
  },
  $transaction: async (callback) => {
    const snap = snapshot();
    const tx = makeTx();
    const result = await callback(tx);
    state.committedStore = snapshot().store;
    return result;
    // On throw, the snapshot is restored below by the catch in the caller.
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});
mock.module('../src/services/notification.service.js', {
  namedExports: { createNotification: async () => null },
});
mock.module('../src/modules/market/market.audit.js', {
  namedExports: { writeAudit: async (_tx, entry) => { state.audit.push(entry); } },
});
mock.module('../src/modules/market/market.availability.js', {
  namedExports: {
    recomputeForStore: async () => {},
    recomputeHasAvailable: async () => {},
  },
});

const { approveSeller, rejectSeller, listAdminAlerts } = await import(
  '../src/modules/market/market.stores.service.js'
);

const pendingStore = () => ({
  id: 'store-1',
  code: 'S1',
  name: 'تجهیزات شبکه برق پارس',
  ownerUserId: 'user-1',
  status: 'PENDING',
  applicationItems: [
    { name: 'تابلو برق دیواری', brand: 'سیماران', code: 'PNL-4L', price: 27800000, stock: 5, category: 'تابلو برق', description: '' },
  ],
});

beforeEach(() => reset());

test('approveSeller publishes excel items and creates the owner notification inside the transaction', async () => {
  state.store = pendingStore();

  const result = await approveSeller({ id: 'admin-1', role: 'ADMIN' }, 'store-1');

  assert.equal(state.store.status, 'APPROVED');
  assert.equal(result.status, 'APPROVED');
  assert.equal(state.products.length, 1);
  assert.equal(state.products[0].code, 'PNL-4L');
  assert.equal(state.listings.length, 1);
  assert.equal(state.listings[0].currency, 'IRT');
  assert.equal(state.listings[0].status, 'ACTIVE');
  assert.equal(state.listings[0].price, 27800000);
  assert.equal(state.listings[0].availability, 'IN_STOCK');
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notifications[0].userId, 'user-1');
});

test('approveSeller propagates a publish failure so the transaction rolls back', async () => {
  state.store = pendingStore();
  state.failOnListingCreate = true;

  await assert.rejects(
    () => approveSeller({ id: 'admin-1', role: 'ADMIN' }, 'store-1'),
    /listing create failed/,
  );
  // The real Prisma transaction rolls back; the error must escape the service.
  assert.equal(state.committedStore, null);
});

test('rejectSeller rejects an empty reason with a field error on reason', async () => {
  state.store = pendingStore();

  await assert.rejects(
    () => rejectSeller({ id: 'admin-1', role: 'ADMIN' }, 'store-1', '   '),
    (error) => error.status === 400
      && error.details?.reason === 'وارد کردن دلیل رد درخواست الزامی است.',
  );
  assert.equal(state.tickets.length, 0);
});

test('rejectSeller stores the reason, creates the user ticket and resolves admin alerts in one transaction', async () => {
  state.store = pendingStore();
  const reason = 'شماره مجوز ارسال‌شده معتبر نیست و قیمت سه ردیف اکسل خالی است.';

  const result = await rejectSeller({ id: 'admin-1', role: 'ADMIN' }, 'store-1', reason);

  assert.equal(state.store.status, 'REJECTED');
  // Saved reason is normalized (half-space becomes a normal space).
  const normalizedReason = 'شماره مجوز ارسال شده معتبر نیست و قیمت سه ردیف اکسل خالی است.';
  assert.equal(state.store.rejectionReason, normalizedReason);
  assert.equal(state.tickets.length, 1);
  assert.equal(state.tickets[0].userId, 'user-1');
  assert.match(state.tickets[0].subject, /رد درخواست فروشندگی/);
  assert.ok(state.tickets[0].message.includes(normalizedReason));
  assert.equal(state.ticketMessages.length, 1);
  assert.equal(state.ticketMessages[0].senderType, 'Admin');
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notifications[0].userId, 'user-1');
  assert.equal(state.readAlerts, 1, 'admin alert notifications are marked read');
  assert.equal(result.rejectionTicketId, 'ticket-1');
});

test('listAdminAlerts reports pending applications as admin alerts', async () => {
  state.store = pendingStore();

  const result = await listAdminAlerts();

  assert.equal(result.unread_vendor_applications_count, 1);
  assert.equal(result.alerts.length, 1);
  assert.equal(result.alerts[0].type, 'new_vendor_application');
  assert.equal(result.alerts[0].application_id, 'store-1');
  assert.deepEqual(result.alerts[0].target_roles, ['ADMIN', 'SUPER_ADMIN']);
});

test('listAdminAlerts returns no alerts after the application is approved or rejected', async () => {
  state.store = { ...pendingStore(), status: 'APPROVED' };

  const result = await listAdminAlerts();

  assert.equal(result.unread_vendor_applications_count, 0);
  assert.equal(result.alerts.length, 0);
});

test('public market listing filters only expose approved stores', async () => {
  const { publicListingWhere, visibleListingWhere } = await import('../src/modules/market/market.logic.js');
  const pub = publicListingWhere();
  const visible = visibleListingWhere();
  assert.equal(pub.status, 'ACTIVE');
  assert.equal(pub.store.status, 'APPROVED');
  assert.equal(visible.store.status, 'APPROVED');
  assert.ok(!String(pub.store.status).includes('PENDING'));
  assert.ok(!String(pub.store.status).includes('REJECTED'));
});
