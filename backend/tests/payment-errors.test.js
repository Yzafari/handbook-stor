import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/utils/response.util.js';
import { isDefinitiveVerifyFailure } from '../src/services/payment-errors.js';

test('gateway rejection codes are definitive', () => {
  for (const code of [-50, -51, -54]) {
    assert.equal(isDefinitiveVerifyFailure(new AppError(400, 'PAYMENT_VERIFICATION_FAILED', 'x', { code })), true);
  }
});
test('network or unknown errors are not definitive', () => {
  assert.equal(isDefinitiveVerifyFailure(new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'x')), false);
  assert.equal(isDefinitiveVerifyFailure(new AppError(400, 'PAYMENT_VERIFICATION_FAILED', 'x', { code: -52 })), false);
  assert.equal(isDefinitiveVerifyFailure(new Error('boom')), false);
});
