const base = 'http://localhost:3000';

async function login(email, password) {
  const r = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  return j?.data?.token;
}

async function call(path, token, opts = {}) {
  const r = await fetch(`${base}${path}`, { ...opts, headers: { ...(opts.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  let body; try { body = await r.json(); } catch { body = null; }
  return { status: r.status, body };
}

const sa = await login('admin3@test.local', 'TestPass123!');
const adm = await login('admin2@test.local', 'TestPass123!');
const usr = await login('user@test.local', 'TestPass123!');

const results = [];
const check = (label, actual, expected) => results.push({ label, actual, expected, ok: actual === expected });

// list products
check('SUPER_ADMIN GET /admin/products', (await call('/api/v1/market/admin/products', sa)).status, 200);
check('ADMIN GET /admin/products', (await call('/api/v1/market/admin/products', adm)).status, 200);
check('USER GET /admin/products', (await call('/api/v1/market/admin/products', usr)).status, 403);

// create product
check('SUPER_ADMIN POST /admin/products', (await call('/api/v1/market/admin/products', sa, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Access Test ' + Date.now() }) })).status, 201);
check('ADMIN POST /admin/products', (await call('/api/v1/market/admin/products', adm, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Allowed ' + Date.now() }) })).status, 201);
check('USER POST /admin/products', (await call('/api/v1/market/admin/products', usr, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Forbidden ' + Date.now() }) })).status, 403);

// internal stores
check('SUPER_ADMIN GET /admin/internal-stores', (await call('/api/v1/market/admin/internal-stores', sa)).status, 200);
check('ADMIN GET /admin/internal-stores', (await call('/api/v1/market/admin/internal-stores', adm)).status, 200);
check('USER GET /admin/internal-stores', (await call('/api/v1/market/admin/internal-stores', usr)).status, 403);

// upload image gate (no file -> 400 for SA, 403 for ADMIN/USER)
check('SUPER_ADMIN POST image (no file)', (await call('/api/v1/market/admin/products/cmy7osa100006z6e3gw2d8u00/image', sa, { method: 'POST' })).status, 400);
check('ADMIN POST image (no file)', (await call('/api/v1/market/admin/products/cmy7osa100006z6e3gw2d8u00/image', adm, { method: 'POST' })).status, 400);
check('USER POST image', (await call('/api/v1/market/admin/products/cmy7osa100006z6e3gw2d8u00/image', usr, { method: 'POST' })).status, 403);

// update product
check('ADMIN PUT /admin/products/:id', (await call('/api/v1/market/admin/products/cmy7osa100006z6e3gw2d8u00', adm, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brand: 'تغییر ' + Date.now() }) })).status, 200);

// Public DTO check
const pub = await call('/api/v1/market/products', null);
const forbidden = ['store', 'storeName', 'supplier', 'seller', 'phone', 'address'];
const raw = JSON.stringify(pub.body);
const leaks = forbidden.filter((k) => new RegExp(`"${k}"\\s*:`).test(raw));
results.push({ label: 'Public /market/products status', actual: pub.status, expected: 200, ok: pub.status === 200 });
results.push({ label: 'Public DTO forbidden key scan', actual: leaks.join(',') || 'none', expected: 'none', ok: leaks.length === 0 });

// Public DTO single product
const prod = await call('/api/v1/market/products/cmy7osa100006z6e3gw2d8u00', null);
const raw2 = JSON.stringify(prod.body);
const leaks2 = forbidden.filter((k) => new RegExp(`"${k}"\\s*:`).test(raw2));
results.push({ label: 'Public product detail status', actual: prod.status, expected: 200, ok: prod.status === 200 });
results.push({ label: 'Public product DTO forbidden key scan', actual: leaks2.join(',') || 'none', expected: 'none', ok: leaks2.length === 0 });
results.push({ label: 'Public product reveals real store name', actual: raw2.includes('انبار داخلی') ? 'yes' : 'no', expected: 'no', ok: !raw2.includes('انبار داخلی') });

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? 'PASS' : 'FAIL'} | ${r.label} | actual=${r.actual} expected=${r.expected}`);
}
console.log(`\nSUMMARY: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
