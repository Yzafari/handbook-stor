import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  canUseConnectionTest,
  isAdminRole,
  isValidContactPhone,
  normalizeContactPhone,
  resolveAvatarUrl,
} from '../src/features/profile/profile.ts';

test('connection test is limited to admin and super admin roles', () => {
  assert.equal(isAdminRole('ADMIN'), true);
  assert.equal(isAdminRole('super_admin'), true);
  assert.equal(isAdminRole('USER'), false);
  assert.equal(isAdminRole(null), false);
  assert.equal(canUseConnectionTest({ role: 'USER' }), false);
  assert.equal(canUseConnectionTest({ role: 'ADMIN' }), true);
  assert.equal(canUseConnectionTest({ role: 'SUPER_ADMIN' }), true);
  assert.equal(canUseConnectionTest(null), false);
});

test('contact phone accepts Persian digits and empty input, rejects bad values', () => {
  assert.equal(normalizeContactPhone('۰۹۱۲ ۳۴۵-۶۷۸۹'), '09123456789');
  assert.equal(normalizeContactPhone('+98 912 345 6789'), '+989123456789');
  assert.equal(isValidContactPhone(''), true);
  assert.equal(isValidContactPhone('۰۹۱۲۳۴۵۶۷۸۹'), true);
  assert.equal(isValidContactPhone('123'), false);
  assert.equal(isValidContactPhone('abc12345'), false);
});

test('avatar paths resolve against the API origin', () => {
  assert.equal(resolveAvatarUrl('/uploads/a.jpg', 'https://host.ir/api/v1'), 'https://host.ir/uploads/a.jpg');
  assert.equal(resolveAvatarUrl('https://cdn.ir/a.jpg', 'https://host.ir/api/v1'), 'https://cdn.ir/a.jpg');
  assert.equal(resolveAvatarUrl(null, 'https://host.ir/api/v1'), null);
});

test('profile and settings are one screen with admin-only connection test', async () => {
  const profile = await readFile(new URL('../src/app/profile.tsx', import.meta.url), 'utf8');
  const settings = await readFile(new URL('../src/app/settings.tsx', import.meta.url), 'utf8');
  const connectionTest = await readFile(new URL('../src/app/connection-test.tsx', import.meta.url), 'utf8');
  const login = await readFile(new URL('../src/app/login.tsx', import.meta.url), 'utf8');
  const guard = await readFile(new URL('../src/core/auth/AccessGuard.tsx', import.meta.url), 'utf8');

  assert.match(settings, /<Redirect href="\/profile" \/>/);
  assert.doesNotMatch(login, /connection-test/);
  assert.doesNotMatch(guard, /'\/connection-test'/);

  assert.match(connectionTest, /if \(!canUseConnectionTest\(user\)\) return <Redirect href="\/profile" \/>;/);
  assert.match(profile, /canUseConnectionTest\(user\) && \(/);
  assert.match(profile, /ConnectionTestCard/);
  assert.match(profile, /api\.post\('\/users\/me\/avatar', form/);
  assert.match(profile, /updateProfile\(\{ fullName: name, phone,/);
  assert.match(profile, /securityQuestion: q, securityAnswer: a/);
  assert.match(profile, /setNotificationsEnabled\(value\)/);
  assert.match(profile, /DocumentPicker\.getDocumentAsync/);
});
