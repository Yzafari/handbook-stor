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
  conductorKey: 'abc_3x70_54_6',
  poleKey: 'p1',
  poleType: 'susp',
  span: 40,
  windSpeed: 25,
  temperature: 15,
  lineAngle: 0,
};

const MV_DEAD = {
  network: 'MV',
  conductorKey: 'acsr_dog',
  poleKey: 'p3',
  poleType: 'dead',
  span: 80,
  windSpeed: 25,
  temperature: 15,
  lineAngle: 0,
};

const MV_ANGLE = {
  network: 'MV',
  conductorKey: 'acsr_dog',
  poleKey: 'p3',
  poleType: 'angle',
  span: 80,
  windSpeed: 30,
  temperature: 40,
  lineAngle: 30,
};

// Reference values follow the corrected conductors.json catalogue.
test('LV span reproduces tension, sag, pole load and span limit', () => {
  const result = calculatePoleMechanics(LV);

  approx(result.tension, 441.468252, 1e-5);
  approx(result.stress, 8.085499, 1e-5);
  approx(result.stressRatio, 0.551835, 1e-5);
  approx(result.sag, 0.471155, 1e-5);
  approx(result.maxSag, 0.875345, 1e-5);
  approx(result.windPressure, 39.0625);
  approx(result.windPerMetre, 1.40625, 1e-5);
  approx(result.windLoad, 56.25, 1e-5);
  approx(result.transverseLoad, 56.25, 1e-5);
  approx(result.poleWindLoad, 55.664063, 1e-5);
  approx(result.moment, 588.339844, 1e-5);
  approx(result.equivalentTipLoad, 81.150323, 1e-5);
  approx(result.utilization, 0.270501, 1e-5);
  approx(result.clearance, 6.224655, 1e-5);
  approx(result.verticalLoad, 41.6, 1e-5);
  approx(result.baseTension, 320, 1e-9);
  assert.equal(result.freeHeight, 7.5);
  assert.equal(result.loadHeight, 7.1);
  assert.equal(result.minClearance, 5.5);
  assert.equal(findMaxSpan(LV), 57);
});

test('dead-end MV pole carries the full conductor tension longitudinally', () => {
  const result = calculatePoleMechanics(MV_DEAD);

  approx(result.tension, 762.389410, 1e-5);
  approx(result.longitudinalLoad, 2287.168230, 1e-5);
  approx(result.transverseLoad, 66.375, 1e-5);
  approx(result.moment, 22437.644130, 1e-5);
  approx(result.equivalentTipLoad, 2255.039611, 1e-5);
  approx(result.utilization, 5.637599, 1e-5);
  assert.equal(result.minClearance, 6);
  assert.equal(findMaxSpan(MV_DEAD), 9);
  assert.equal(classifyUtilization(result.utilization), 3);
  assert.equal(UTILIZATION_LABELS[3], 'شکسته');
});

test('angle pole adds the deviation load at 30 degrees', () => {
  const result = calculatePoleMechanics(MV_ANGLE);

  approx(result.tension, 620.916641, 1e-5);
  approx(result.angleLoad, 321.410104, 1e-5);
  approx(result.transverseLoad, 1155.390312, 1e-5);
  approx(result.transverseMoment, 11861.232057, 1e-5);
  approx(result.utilization, 2.980209, 1e-5);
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
