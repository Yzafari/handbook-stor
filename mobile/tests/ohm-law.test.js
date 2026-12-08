import test from 'node:test';
import assert from 'node:assert/strict';
// Requires Node.js >= 22.18.0 for built-in TypeScript type stripping.
import {
  calculateOhmLaw,
  formatImpedanceCartesian,
  formatImpedancePolar,
} from '../src/features/technical-tools/services/ohm-law.service.ts';

const SINGLE = {
  network: 'single',
  voltageReference: 'lineToNeutral',
  loadType: 'inductive',
};

function run(inputs) {
  return calculateOhmLaw({ ...SINGLE, ...inputs });
}

function approx(actual, expected, tolerance = 0.001) {
  assert.ok(
    Math.abs(actual - expected) <= Math.abs(expected) * tolerance + 1e-6,
    `expected ${expected}, got ${actual}`
  );
}

test('voltage and current give impedance and power for a resistive load', () => {
  const result = run({ voltage: 230, current: 10 });

  approx(result.impedanceMagnitude, 23);
  approx(result.resistance, 23);
  approx(result.reactance, 0);
  approx(result.powerFactor, 1);
  approx(result.apparentPower, 2300);
  approx(result.activePower, 2300);
  approx(result.reactivePower, 0);
  assert.equal(result.computed.resistance, true);
  assert.equal(result.computed.powerFactor, true);
});

test('resistance with voltage and current splits impedance into R and X', () => {
  const result = run({ voltage: 230, current: 10, resistance: 20 });

  approx(result.impedanceMagnitude, 23);
  approx(result.reactance, Math.sqrt(23 * 23 - 400));
  approx(result.powerFactor, 20 / 23);
  approx(result.activePower, 2000);
  approx(result.reactivePower, 100 * Math.sqrt(23 * 23 - 400));
  approx(result.impedanceAngleDeg, (Math.atan2(Math.sqrt(129), 20) * 180) / Math.PI);
});

test('resistance and current alone derive the voltage through Ohm law', () => {
  const result = run({ current: 10, resistance: 23 });

  approx(result.voltageLineToNeutral, 230);
  approx(result.voltageLineToLine, 230);
  approx(result.impedanceMagnitude, 23);
  approx(result.powerFactor, 1);
  approx(result.activePower, 2300);
});

test('three-phase power uses √3 · U · I and a per-phase impedance', () => {
  const result = run({
    network: 'three',
    voltageReference: 'lineToLine',
    voltage: 400,
    current: 10,
    powerFactor: 0.8,
  });

  approx(result.voltageLineToNeutral, 400 / Math.sqrt(3));
  approx(result.impedanceMagnitude, 400 / Math.sqrt(3) / 10);
  approx(result.apparentPower, Math.sqrt(3) * 400 * 10);
  approx(result.activePower, Math.sqrt(3) * 400 * 10 * 0.8);
  approx(result.reactivePower, Math.sqrt(3) * 400 * 10 * 0.6);
  approx(result.resistance, (400 / Math.sqrt(3) / 10) * 0.8);
  approx(result.reactance, (400 / Math.sqrt(3) / 10) * 0.6);
});

test('phase-to-neutral input is converted to the line voltage for three-phase', () => {
  const result = run({
    network: 'three',
    voltageReference: 'lineToNeutral',
    voltage: 230,
    current: 10,
  });

  approx(result.voltageLineToLine, 230 * Math.sqrt(3));
  approx(result.apparentPower, 6900);
  approx(result.computed.voltage, false);
});

test('medium voltage works in SI units and reports the line voltage', () => {
  const result = run({
    network: 'medium',
    voltageReference: 'lineToLine',
    voltage: 20000,
    current: 100,
    powerFactor: 0.9,
  });

  approx(result.voltageLineToNeutral, 20000 / Math.sqrt(3));
  approx(result.apparentPower, Math.sqrt(3) * 20000 * 100);
  approx(result.activePower, Math.sqrt(3) * 20000 * 100 * 0.9);
  approx(result.reactivePower, Math.sqrt(3) * 20000 * 100 * Math.sqrt(0.19));
});

test('capacitive load makes reactive power and reactance negative', () => {
  const result = run({ voltage: 230, current: 10, reactance: 10, loadType: 'capacitive' });

  approx(result.resistance, Math.sqrt(23 * 23 - 100));
  approx(result.reactivePower, -1000);
  approx(result.reactance, -10);
  assert.ok(result.impedanceAngleDeg < 0);
});

test('cos φ is derived from P and Q when it is not entered', () => {
  const result = run({ voltage: 230, current: 10, activePower: 1840, reactivePower: 1380 });

  approx(result.powerFactor, 0.8);
  approx(result.apparentPower, 2300);
});

test('active power with current and cos φ derives the voltage', () => {
  const result = run({ current: 10, activePower: 2000, powerFactor: 0.9 });

  approx(result.voltageLineToNeutral, 2000 / 9);
  approx(result.resistance, 20);
  approx(result.computed.voltage, true);
});

test('power factor defaults to 1 only when it cannot be derived', () => {
  const result = run({ current: 5, resistance: 10 });

  approx(result.powerFactor, 1);
  assert.ok(result.assumptions.some((note) => note.includes('ضریب توان')));
});

test('inconsistent inputs are rejected with the conflicting quantities named', () => {
  assert.throws(
    () => run({ voltage: 230, current: 10, resistance: 20, powerFactor: 0.95 }),
    /تناقض[\s\S]*ضریب توان/
  );

  assert.throws(
    () => run({ voltage: 230, current: 10, activePower: 3000 }),
    /تناقض[\s\S]*توان اکتیو/
  );
});

test('a resistance larger than the impedance is reported clearly', () => {
  assert.throws(() => run({ voltage: 230, current: 10, resistance: 25 }), /بزرگ‌تر/);
});

test('insufficient inputs ask for more quantities instead of guessing', () => {
  assert.throws(() => run({ voltage: 230 }), /اطلاعات کافی/);
  assert.throws(() => run({ resistance: 20 }), /اطلاعات کافی/);
});

test('out-of-range power factor is rejected', () => {
  assert.throws(() => run({ voltage: 230, current: 10, powerFactor: 1.5 }), /ضریب توان/);
});

test('impedance is formatted in both cartesian and polar form', () => {
  assert.equal(formatImpedanceCartesian(20, 11.358), '20 + j11.358 Ω');
  assert.equal(formatImpedanceCartesian(20, -10), '20 − j10 Ω');
  assert.match(formatImpedancePolar(23, 29.54), /^23 ∠ 29\.54° Ω$/);
});
