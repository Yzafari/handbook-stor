import test from 'node:test';
import assert from 'node:assert/strict';
import { commissionRateBpFromPercent } from '../src/modules/market/market.money.js';

test('a percentage commission is converted to basis points', () => {
  assert.equal(commissionRateBpFromPercent(5), 500);
  assert.equal(commissionRateBpFromPercent('7.25'), 725);
  assert.equal(commissionRateBpFromPercent(0.5), 50);
});

test('missing, zero or negative rates mean no commission', () => {
  assert.equal(commissionRateBpFromPercent(null), 0);
  assert.equal(commissionRateBpFromPercent(undefined), 0);
  assert.equal(commissionRateBpFromPercent(0), 0);
  assert.equal(commissionRateBpFromPercent(-3), 0);
  assert.equal(commissionRateBpFromPercent('not-a-number'), 0);
});

test('rates above 100% are clamped', () => {
  assert.equal(commissionRateBpFromPercent(150), 10000);
});