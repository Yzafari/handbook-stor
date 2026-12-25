import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { readFile } from 'node:fs/promises';

const state = { categories: [], items: [], audits: [], seq: 0 };
const calls = {};
const now = () => new Date('2026-12-25T10:00:00.000Z');

const prisma = {
  serviceCategory: {
    count: async () => state.categories.length,
    createMany: async ({ data }) => {
      calls.createMany = data;
      for (const row of data) {
        if (state.categories.some((c) => c.key === row.key)) continue;
        state.categories.push({ id: `cat-${++state.seq}`, createdAt: now(), updatedAt: now(), ...row });
      }
      return { count: data.length };
    },
    findMany: async (args = {}) => {
      calls.findMany = args;
      const rows = [...state.categories].sort((a, b) => a.sortOrder - b.sortOrder);
      if (args.select) {
        return rows.map((row) => Object.fromEntries(Object.keys(args.select).map((key) => [key, row[key]])));
      }
      return rows;
    },
    findUnique: async ({ where }) =>
      state.categories.find((c) => (where.id ? c.id === where.id : c.key === where.key)) ?? null,
    aggregate: async () => ({
      _max: { sortOrder: state.categories.reduce((max, c) => Math.max(max, c.sortOrder), -1) },
    }),
    create: async ({ data }) => {
      calls.createCategory = data;
      const row = { id: `cat-${++state.seq}`, createdAt: now(), updatedAt: now(), ...data };
      state.categories.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = state.categories.find((c) => c.id === where.id);
      Object.assign(row, data);
      return row;
    },
    delete: async ({ where }) => {
      const index = state.categories.findIndex((c) => c.id === where.id);
      return state.categories.splice(index, 1)[0];
    },
  },
  serviceItem: {
    findMany: async () => state.items,
    findFirst: async ({ where }) =>
      state.items.find((item) => Object.entries(where).every(([key, value]) => item[key] === value)) ?? null,
    findUnique: async ({ where }) => state.items.find((item) => item.id === where.id) ?? null,
    count: async ({ where } = {}) =>
      state.items.filter((item) => !where?.category || item.category === where.category).length,
    groupBy: async () => {
      const counts = new Map();
      for (const item of state.items) counts.set(item.category, (counts.get(item.category) || 0) + 1);
      return [...counts].map(([category, count]) => ({ category, _count: { _all: count } }));
    },
    create: async ({ data }) => {
      calls.createItem = data;
      const row = { id: `svc-${++state.seq}`, ...data };
      state.items.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      calls.updateItem = data;
      const row = state.items.find((item) => item.id === where.id);
      Object.assign(row, data);
      return row;
    },
    delete: async ({ where }) => {
      const index = state.items.findIndex((item) => item.id === where.id);
      return state.items.splice(index, 1)[0];
    },
  },
  serviceItemAudit: {
    create: async ({ data }) => {
      state.audits.push(data);
      return data;
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prisma,
  namedExports: { prisma },
});

const svc = await import('../src/services/services.service.js');

const reset = (categories = []) => {
  state.categories = categories;
  state.items = [];
  state.audits = [];
  state.seq = 0;
  for (const key of Object.keys(calls)) delete calls[key];
};

beforeEach(() => reset());

test('default tabs are seeded once and later admin changes are not overwritten', async () => {
  reset();
  assert.equal(await svc.ensureDefaultServiceCategories(), svc.SERVICE_CATEGORIES.length);
  assert.equal(state.categories.length, svc.SERVICE_CATEGORIES.length);

  state.categories[0].label = 'نام ویرایش‌شده';
  const before = state.categories.length;
  assert.equal(await svc.ensureDefaultServiceCategories(), 0);
  assert.equal(state.categories.length, before);
  assert.equal(state.categories[0].label, 'نام ویرایش‌شده');
});

test('public categories come from the database in order, with built-in fallback when empty', async () => {
  reset();
  assert.deepEqual(await svc.listPublicCategories(), svc.SERVICE_CATEGORIES);

  reset([
    { id: 'c2', key: 'tenders', label: 'مناقصات', sortOrder: 2, createdAt: now() },
    { id: 'c1', key: 'government', label: 'دولت', sortOrder: 1, createdAt: now() },
  ]);
  assert.deepEqual(await svc.listPublicCategories(), [
    { key: 'government', label: 'دولت' },
    { key: 'tenders', label: 'مناقصات' },
  ]);
});

test('admin category list includes the number of links per tab', async () => {
  reset([
    { id: 'c1', key: 'government', label: 'دولت', sortOrder: 0 },
    { id: 'c2', key: 'tenders', label: 'مناقصات', sortOrder: 1 },
  ]);
  state.items = [
    { id: 'i1', category: 'government' },
    { id: 'i2', category: 'government' },
    { id: 'i3', category: 'tenders' },
  ];
  const rows = await svc.listAllCategories();
  assert.equal(rows[0].itemCount, 2);
  assert.equal(rows[1].itemCount, 1);
});

test('creating a tab trims the label, generates a key and appends it to the end', async () => {
  reset([
    { id: 'c1', key: 'government', label: 'دولت', sortOrder: 0 },
    { id: 'c2', key: 'tenders', label: 'مناقصات', sortOrder: 1 },
  ]);
  const created = await svc.createServiceCategory({ data: { label: '  خدمات جدید  ' } });
  assert.equal(created.label, 'خدمات جدید');
  assert.match(created.key, /^cat-[a-z0-9]+$/);
  assert.equal(created.sortOrder, 2);

  const ascii = await svc.createServiceCategory({ data: { label: 'New Links' } });
  assert.equal(ascii.key, 'new-links');

  await assert.rejects(() => svc.createServiceCategory({ data: { label: '   ' } }), /نام تب الزامی است/);
  await assert.rejects(
    () => svc.createServiceCategory({ data: { label: 'تکراری', key: 'government' } }),
    /از قبل وجود دارد/,
  );
});

test('renaming a tab keeps its key and unknown tabs return 404', async () => {
  reset([{ id: 'c1', key: 'government', label: 'دولت', sortOrder: 0 }]);
  const updated = await svc.updateServiceCategory({ id: 'c1', data: { label: ' خدمات دولتی ' } });
  assert.equal(updated.label, 'خدمات دولتی');
  assert.equal(updated.key, 'government');

  await assert.rejects(() => svc.updateServiceCategory({ id: 'missing', data: { label: 'x' } }), /یافت نشد/);
  await assert.rejects(() => svc.updateServiceCategory({ id: 'c1', data: { label: ' ' } }), /نام تب الزامی است/);
});

test('deleting a tab is blocked when it has links or is the last tab', async () => {
  reset([
    { id: 'c1', key: 'government', label: 'دولت', sortOrder: 0 },
    { id: 'c2', key: 'tenders', label: 'مناقصات', sortOrder: 1 },
  ]);
  state.items = [{ id: 'i1', category: 'government' }];

  await assert.rejects(() => svc.deleteServiceCategory({ id: 'c1' }), /هنوز لینک دارد/);
  await svc.deleteServiceCategory({ id: 'c2' });
  assert.deepEqual(state.categories.map((c) => c.key), ['government']);

  state.items = [];
  await assert.rejects(() => svc.deleteServiceCategory({ id: 'c1' }), /حداقل یک تب/);
  await assert.rejects(() => svc.deleteServiceCategory({ id: 'missing' }), /یافت نشد/);
});

test('links can be added and edited with a valid tab, title and URL', async () => {
  reset([{ id: 'c1', key: 'government', label: 'دولت', sortOrder: 0 }]);

  const created = await svc.createService({
    data: { title: '  لینک تست  ', url: '  https://a.ir  ', category: 'government' },
    actor: { id: 'admin-1' },
  });
  assert.equal(created.title, 'لینک تست');
  assert.equal(created.url, 'https://a.ir');
  assert.equal(created.category, 'government');
  assert.equal(state.audits.at(-1).action, 'CREATE');

  const updated = await svc.updateService({
    id: created.id,
    data: { title: 'لینک ویرایش‌شده', url: 'https://b.ir' },
    actor: { id: 'admin-1' },
  });
  assert.equal(updated.title, 'لینک ویرایش‌شده');
  assert.equal(updated.url, 'https://b.ir');
  assert.equal(state.audits.at(-1).action, 'UPDATE');

  await assert.rejects(
    () => svc.createService({ data: { title: 'بدون تب', url: 'https://x.ir', category: 'unknown' } }),
    /دسته‌بندی انتخاب‌شده معتبر نیست/,
  );
  await assert.rejects(
    () => svc.createService({ data: { title: '  ', url: 'https://x.ir', category: 'government' } }),
    /عنوان لینک الزامی است/,
  );
  await assert.rejects(
    () => svc.updateService({ id: created.id, data: { title: '' } }),
    /عنوان لینک الزامی است/,
  );
});

test('admins and super admins can manage tabs and links through the admin routes', async () => {
  const routes = await readFile(new URL('../src/routes/admin.routes.js', import.meta.url), 'utf8');

  assert.ok(
    routes.indexOf("router.get('/services/categories'") < routes.indexOf("router.get('/services/:id'"),
    'category routes must be registered before the /services/:id route',
  );

  for (const route of [
    "router.get('/services/categories'",
    "router.post('/services/categories'",
    "router.patch('/services/categories/:id'",
    "router.delete('/services/categories/:id'",
  ]) {
    assert.ok(routes.includes(route), `${route} must exist`);
  }

  const editableRoutes = [
    "router.post('/services',",
    "router.patch('/services/:id',",
    "router.post('/services/:id/toggle',",
    "router.delete('/services/:id',",
  ];
  for (const route of editableRoutes) {
    const start = routes.indexOf(route);
    assert.ok(start >= 0, `${route} must exist`);
    const line = routes.slice(start, routes.indexOf('\n', start));
    assert.ok(line.includes('canEditServices'), `${route} must be open to both ADMIN and SUPER_ADMIN`);
  }
  assert.match(routes, /const canEditServices = authorizeRoles\(ROLES\.ADMIN, ROLES\.SUPER_ADMIN\);/);
  assert.ok(!routes.includes("authorizeRoles(ROLES.SUPER_ADMIN), adminController.createServiceItem"));
});
