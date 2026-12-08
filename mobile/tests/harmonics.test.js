import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateHarmonics } from '../src/features/technical-tools/services/harmonics.service.ts';

function approx(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

test('matches the reference example: 100 A with 8, 12 and 6 A harmonics', () => {
  const result = calculateHarmonics(100, [
    { order: 3, current: 8 },
    { order: 5, current: 12 },
    { order: 7, current: 6 },
  ]);

  approx(result.harmonicsRms, 15.6205, 1e-4);
  approx(result.thdPercent, 15.6205, 1e-4);
  approx(result.rmsCurrent, 101.2126, 1e-4);
  assert.equal(result.dominantOrder, 5);
  assert.equal(result.dominantCurrent, 12);
});

test('a single harmonic gives the simple square-sum result', () => {
  const result = calculateHarmonics(100, [{ order: 5, current: 20 }]);

  approx(result.thdPercent, 20, 1e-9);
  approx(result.rmsCurrent, Math.sqrt(10400), 1e-9);
});

test('harmonics are returned sorted by order', () => {
  const result = calculateHarmonics(50, [
    { order: 7, current: 3 },
    { order: 3, current: 5 },
  ]);

  assert.deepEqual(
    result.harmonics.map((entry) => entry.order),
    [3, 7]
  );
});

test('invalid harmonic data is rejected', () => {
  assert.throws(() => calculateHarmonics(0, [{ order: 3, current: 5 }]), /جریان اصلی/);
  assert.throws(() => calculateHarmonics(100, []), /حداقل یک هارمونیک/);
  assert.throws(() => calculateHarmonics(100, [{ order: 1, current: 5 }]), /مرتبه هارمونیک/);
  assert.throws(() => calculateHarmonics(100, [{ order: 3.5, current: 5 }]), /مرتبه هارمونیک/);
  assert.throws(() => calculateHarmonics(100, [{ order: 3, current: 0 }]), /بزرگ‌تر از صفر/);
  assert.throws(
    () =>
      calculateHarmonics(100, [
        { order: 3, current: 5 },
        { order: 3, current: 4 },
      ]),
    /تکراری/
  );
});
