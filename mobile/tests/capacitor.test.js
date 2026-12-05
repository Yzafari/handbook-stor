import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCapacitorBank,
  powerFactorFromPenalty,
} from '../src/features/technical-tools/services/capacitor.service.ts';

function approx(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

const BASE = {
  frequency: 50,
  activePower: 10000,
  initialPowerFactor: 0.8,
  targetPowerFactor: 0.95,
};

test('single-phase bank sizes Qc, capacitance and current', () => {
  const result = calculateCapacitorBank({ ...BASE, network: 'single', voltage: 230 });

  approx(result.initialReactivePower, 7500, 1e-9);
  approx(result.compensationReactivePower, 4213.1592, 1e-6);
  approx(result.capacitance, 0.0002535067, 1e-5);
  approx(result.capacitorCurrent, 18.3181, 1e-4);
  approx(result.bankLineCurrent, result.capacitorCurrent, 1e-9);
});

test('three-phase bank uses the line voltage and phase current', () => {
  const result = calculateCapacitorBank({ ...BASE, network: 'three', voltage: 400 });

  approx(result.phaseVoltage, 230.9401, 1e-4);
  approx(result.compensationReactivePower, 4213.1592, 1e-6);
  approx(result.capacitance, 8.3818134e-5, 1e-6);
  approx(result.capacitorCurrent, 6.0811711, 1e-6);
  approx(result.bankLineCurrent, 6.0811711, 1e-6);
});

test('a target power factor at or below the present one is rejected', () => {
  assert.throws(
    () =>
      calculateCapacitorBank({
        ...BASE,
        network: 'single',
        voltage: 230,
        targetPowerFactor: 0.8,
      }),
    /بزرگ‌تر از ضریب توان فعلی/
  );
});

test('invalid magnitudes are rejected with the field name', () => {
  assert.throws(
    () => calculateCapacitorBank({ ...BASE, network: 'single', voltage: 0 }),
    /ولتاژ/
  );
  assert.throws(
    () =>
      calculateCapacitorBank({
        ...BASE,
        network: 'single',
        voltage: 230,
        initialPowerFactor: 1.2,
      }),
    /ضریب توان فعلی/
  );
});

test('bill penalty converts to the power factor shown in the reference', () => {
  approx(powerFactorFromPenalty(10), 0.8181818, 1e-6);
  approx(powerFactorFromPenalty(0), 0.9, 1e-9);

  assert.throws(() => powerFactorFromPenalty(-1), /ضریب زیان/);
  assert.throws(() => powerFactorFromPenalty(100), /ضریب زیان/);
});

test('the bill power factor feeds the bank sizing', () => {
  const powerFactor = powerFactorFromPenalty(10);
  const result = calculateCapacitorBank({
    network: 'single',
    voltage: 230,
    frequency: 50,
    activePower: 10000,
    initialPowerFactor: powerFactor,
    targetPowerFactor: 0.95,
  });

  approx(result.initialPowerFactor, 0.8181818, 1e-6);
  approx(result.compensationReactivePower, 3740.4426, 1e-6);
});
