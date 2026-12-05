import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTILIZATION_LABELS,
  calculatePoleMechanics,
  classifyClearance,
  classifySpan,
  classifyUtilization,
  classifyWind,
  findMaxSpan,
} from '../src/features/technical-tools/services/pole-mechanical.service.ts';

function approx(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

const LV = {
  network: 'LV',
  conductorKey: 'lv1',
  poleKey: 'p1',
  poleType: 'susp',
  span: 40,
  windSpeed: 25,
  temperature: 15,
  lineAngle: 0,
};

const MV_DEAD = {
  network: 'MV',
  conductorKey: 'mv2',
  poleKey: 'p3',
  poleType: 'dead',
  span: 80,
  windSpeed: 25,
  temperature: 15,
  lineAngle: 0,
};

const MV_ANGLE = {
  network: 'MV',
  conductorKey: 'mv2',
  poleKey: 'p3',
  poleType: 'angle',
  span: 80,
  windSpeed: 30,
  temperature: 40,
  lineAngle: 30,
};

// Reference values come from the supplied simulator for the same inputs.
test('LV span reproduces tension, sag, pole load and span limit', () => {
  const result = calculatePoleMechanics(LV);

  approx(result.tension, 415.498162);
  approx(result.stress, 7.609856);
  approx(result.stressRatio, 0.53269);
  approx(result.sag, 0.472204, 1e-5);
  approx(result.maxSag, 0.853308, 1e-5);
  approx(result.windPressure, 39.0625);
  approx(result.windPerMetre, 1.25);
  approx(result.windLoad, 50);
  approx(result.transverseLoad, 50);
  approx(result.poleWindLoad, 55.664063);
  approx(result.moment, 543.964844);
  approx(result.equivalentTipLoad, 75.029634);
  approx(result.utilization, 0.250099);
  approx(result.clearance, 6.246692);
  approx(result.verticalLoad, 39.24);
  approx(result.baseTension, 312, 1e-9);
  assert.equal(result.freeHeight, 7.5);
  assert.equal(result.loadHeight, 7.1);
  assert.equal(result.minClearance, 5.5);
  assert.equal(findMaxSpan(LV), 58);
});

test('dead-end MV pole carries the full conductor tension longitudinally', () => {
  const result = calculatePoleMechanics(MV_DEAD);

  approx(result.tension, 765.461283);
  approx(result.longitudinalLoad, 2296.383848);
  approx(result.transverseLoad, 66.328125);
  approx(result.moment, 22527.842506);
  approx(result.equivalentTipLoad, 2264.104774);
  approx(result.utilization, 5.660262);
  assert.equal(result.minClearance, 6);
  assert.equal(findMaxSpan(MV_DEAD), 9);
  assert.equal(classifyUtilization(result.utilization), 3);
  assert.equal(UTILIZATION_LABELS[3], 'شکسته');
});

test('angle pole adds the deviation load at 30 degrees', () => {
  const result = calculatePoleMechanics(MV_ANGLE);

  approx(result.tension, 625.48809);
  approx(result.angleLoad, 323.77646);
  approx(result.transverseLoad, 1162.354381);
  approx(result.transverseMoment, 11929.479938);
  approx(result.utilization, 2.997357);
  assert.equal(result.exposedLength, 80);
});

test('utilization thresholds match the colour bands of the simulator', () => {
  assert.equal(classifyUtilization(0.69), 0);
  assert.equal(classifyUtilization(0.7), 1);
  assert.equal(classifyUtilization(1), 1);
  assert.equal(classifyUtilization(1.01), 2);
  assert.equal(classifyUtilization(2), 3);

  assert.equal(classifyWind(24), 0);
  assert.equal(classifyWind(25), 1);
  assert.equal(classifyWind(35), 2);

  assert.equal(classifyClearance(6.6, 6), 0);
  assert.equal(classifyClearance(6.2, 6), 1);
  assert.equal(classifyClearance(5.9, 6), 2);

  assert.equal(classifySpan(50, 58), 0);
  assert.equal(classifySpan(55, 58), 1);
  assert.equal(classifySpan(59, 58), 2);
});

test('invalid inputs are rejected instead of producing NaN results', () => {
  assert.throws(() => calculatePoleMechanics({ ...LV, span: 0 }), /اسپن/);
  assert.throws(() => calculatePoleMechanics({ ...LV, windSpeed: -1 }), /باد/);
});
