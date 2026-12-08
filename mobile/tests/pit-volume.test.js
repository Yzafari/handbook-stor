import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PITS,
  DEFAULT_PIT_SETTINGS,
  calculatePit,
  createPit,
  defaultPoleDiameters,
  summarizePits,
} from '../src/features/technical-tools/services/pit-volume.service.ts';

function approx(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

// Reference values come from the supplied simulator with its default settings.
test('default LV pit matches the simulator volumes', () => {
  const result = calculatePit(DEFAULT_PITS[0], DEFAULT_PIT_SETTINGS);

  assert.equal(result.depth, 1.6);
  approx(result.taper, 0.015);
  approx(result.tan, 0.0075);
  approx(result.angle, 0.42971, 1e-4);
  approx(result.bottomDiameter, 0.295);
  approx(result.groundDiameter, 0.2725);
  approx(result.area, 0.64);
  assert.equal(result.stoneHeight, 0.96);
  approx(result.excavation, 1.024);
  approx(result.poleVolume, 0.094903, 1e-5);
  approx(result.stoneVolume, 0.558153, 1e-5);
  approx(result.mortarVolume, 0.370944, 1e-5);
  approx(result.stoneTaperExtra, 0.002533, 1e-4);
  approx(result.mortarTaperExtra, 0.005088, 1e-4);
  approx(result.looseSoil, 1.28);
  approx(result.stoneWithWaste, 0.58606, 1e-5);
  approx(result.cement, 155.796627, 1e-5);
  approx(result.sand, 0.389492, 1e-5);
  approx(result.gap, 0.2525);
  assert.equal(result.fits, true);
  assert.equal(result.standard, true);
});

test('cylindrical pit uses the circular footprint', () => {
  const pit = { ...createPit(12, 400), shape: 'circ' };
  const result = calculatePit(pit, DEFAULT_PIT_SETTINGS);

  approx(result.area, Math.PI / 4);
  approx(result.excavation, 1.492257, 1e-5);
  approx(result.stoneVolume, 0.799688, 1e-5);
  approx(result.mortarVolume, 0.532405, 1e-5);
});

test('totals multiply each pit by its count and keep the grand totals', () => {
  const totals = summarizePits(DEFAULT_PITS, DEFAULT_PIT_SETTINGS);

  assert.equal(totals.count, 17);
  approx(totals.excavation, 25.212);
  approx(totals.poleVolume, 2.089492, 1e-5);
  approx(totals.stoneVolume, 13.883718, 1e-5);
  approx(totals.mortarVolume, 9.23879, 1e-5);
  approx(totals.looseSoil, 31.515);
  approx(totals.stoneWithWaste, 14.577904, 1e-5);
  approx(totals.mortarWithWaste, 9.700729, 1e-5);
  approx(totals.cement, 3880.291751, 1e-5);
  approx(totals.sand, 9.700729, 1e-5);
  approx(totals.taperExtra, 0.168084, 1e-5);
  assert.equal(totals.cementBags, 78);
  assert.equal(totals.allStandard, true);
});

test('standard and fit checks flag unrealistic pits', () => {
  const shallowStone = {
    ...createPit(9, 200),
    stoneRatio: 0.1,
  };
  const shallowResult = calculatePit(shallowStone, DEFAULT_PIT_SETTINGS);
  assert.equal(shallowResult.stoneStandard, false);
  assert.equal(shallowResult.standard, false);

  const tightMortar = calculatePit(createPit(9, 200), {
    ...DEFAULT_PIT_SETTINGS,
    minMortarHeight: 2,
  });
  assert.equal(tightMortar.mortarStandard, false);

  const deepPit = calculatePit({ ...createPit(12, 400), embedDepth: 7 }, DEFAULT_PIT_SETTINGS);
  assert.equal(deepPit.fits, false);
});

test('pole length and strength define the estimated diameters and embedment', () => {
  const pit = createPit(9, 200);
  assert.equal(pit.embedDepth, 1.5);
  assert.deepEqual(defaultPoleDiameters(9, 200), {
    diameter1: 0.295,
    height1: 0,
    diameter2: 0.16,
    height2: 9,
  });
  assert.throws(() => calculatePit({ ...pit, width: 0 }, DEFAULT_PIT_SETTINGS), /ابعاد/);
});
