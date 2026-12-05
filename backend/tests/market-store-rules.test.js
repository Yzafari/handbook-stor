import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkStoreAction,
  STORE_ACTIONS,
  storeNotification,
} from '../src/modules/market/market.store-rules.js';

test('every store action has a non-empty from array', () => {
  for (const action of Object.values(STORE_ACTIONS)) {
    assert.ok(Array.isArray(action.from));
    assert.ok(action.from.length > 0);
  }
});

test('approve rejects an already approved store', () => {
  assert.deepEqual(
    checkStoreAction({
      action: 'approve',
      currentStatus: 'APPROVED',
      role: 'ADMIN',
    }),
    { ok: false, code: 'INVALID_STATE', status: 409 },
  );
});

test('approve allows an admin to approve a pending store', () => {
  assert.equal(
    checkStoreAction({
      action: 'approve',
      currentStatus: 'PENDING',
      role: 'ADMIN',
    }).ok,
    true,
  );
});

test('reject requires a non-blank reason', () => {
  for (const reason of [undefined, '   ']) {
    assert.deepEqual(
      checkStoreAction({
        action: 'reject',
        currentStatus: 'PENDING',
        role: 'ADMIN',
        reason,
      }),
      { ok: false, code: 'REASON_REQUIRED', status: 400 },
    );
  }
});

test('only a super admin can close an approved store', () => {
  assert.deepEqual(
    checkStoreAction({
      action: 'close',
      currentStatus: 'APPROVED',
      role: 'ADMIN',
      reason: 'درخواست',
    }),
    { ok: false, code: 'FORBIDDEN_ROLE', status: 403 },
  );

  assert.equal(
    checkStoreAction({
      action: 'close',
      currentStatus: 'APPROVED',
      role: 'SUPER_ADMIN',
      reason: 'درخواست',
    }).ok,
    true,
  );
});

test('USER is forbidden from every store action', () => {
  for (const action of Object.keys(STORE_ACTIONS)) {
    assert.deepEqual(
      checkStoreAction({
        action,
        currentStatus: STORE_ACTIONS[action].from[0],
        role: 'USER',
        reason: 'دلیل',
      }),
      { ok: false, code: 'FORBIDDEN_ROLE', status: 403 },
    );
  }
});

test('unknown actions are rejected', () => {
  assert.deepEqual(
    checkStoreAction({
      action: 'unknown',
      currentStatus: 'PENDING',
      role: 'ADMIN',
    }),
    { ok: false, code: 'INVALID_ACTION', status: 400 },
  );
});

test('reject notification includes the store name and reason', () => {
  const notification = storeNotification(
    'reject',
    'فروشگاه تست',
    'ناقص بودن مدارک',
  );

  assert.ok(notification.body.includes('فروشگاه تست'));
  assert.ok(notification.body.includes('ناقص بودن مدارک'));
});
