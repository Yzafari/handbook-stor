import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDER_FORMULA_VERSION,
  analyzeFeeder,
  estimateMvFromLv,
} from '../src/features/technical-tools/services/feeder.service.ts';

// Reference numbers produced by the attached GridHand Feeder Analyzer 0.1.0
// source (standalone JS), so the port is compared with the original model and
// not with itself.
const DEFAULT_INPUT = {
  sourceVoltageKV: 20,
  sections: Array.from({ length: 4 }, () => ({ lengthKm: 1.5, rOhmPerKm: 0.32, xOhmPerKm: 0.35 })),
  loads: [
    { node: 1, pKW: 500, qKvar: 164.34 },
    { node: 2, pKW: 700, qKvar: 297.96 },
    { node: 3, pKW: 600, qKvar: 290.59 },
    { node: 4, pKW: 400, qKvar: 131.47 },
  ],
};

function close(actual, expected, tolerance = 1e-9, message = '') {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} expected ${expected}, got ${actual}`
  );
}

test('default feeder reproduces the reference end voltage, drop and losses', () => {
  const result = analyzeFeeder(DEFAULT_INPUT);

  assert.equal(result.converged, true);
  assert.equal(result.iterations, 2);
  assert.equal(result.totalLengthKm, 6);
  assert.equal(result.totalPKW, 2200);
  close(result.totalQKvar, 884.3599999999999, 1e-9, 'total Q');
  close(result.endVoltageKV, 19.815574299653612, 1e-9, 'end voltage');
  close(result.endDropPercent, 0.9221285017319402, 1e-9, 'end drop');
  close(result.totalLossKW, 12.517505023400306, 1e-9, 'total loss');
});

test('default feeder reproduces the reference node voltages and section currents', () => {
  const result = analyzeFeeder(DEFAULT_INPUT);

  const expectedVoltages = [20, 19.92398555, 19.864057254177684, 19.82873811010643, 19.815574299653612];
  result.nodeVoltagesKV.forEach((value, index) => {
    close(value, expectedVoltages[index], 1e-9, `node voltage ${index}`);
  });

  const expectedCurrents = [
    68.44762358670071,
    53.498335222222934,
    31.54778538558382,
    12.259690569296808,
  ];
  result.sectionResults.forEach((section, index) => {
    close(section.currentA, expectedCurrents[index], 1e-9, `section current ${index + 1}`);
    assert.equal(section.section, index + 1);
    close(section.fromKm, index * 1.5, 1e-9, `section ${index + 1} from`);
    close(section.toKm, (index + 1) * 1.5, 1e-9, `section ${index + 1} to`);
  });

  close(result.sectionResults[0].copperLossKW, 6.746511131520001, 1e-9, 'section 1 loss');
  assert.equal(result.voltagePoints.length, 5);
  assert.equal(result.currentPoints.length, 4);
});

test('single section feeder matches the reference model', () => {
  const result = analyzeFeeder({
    sourceVoltageKV: 20,
    sections: [{ lengthKm: 2, rOhmPerKm: 0.4, xOhmPerKm: 0.35 }],
    loads: [{ node: 1, pKW: 1000, qKvar: 400 }],
  });

  close(result.sectionResults[0].currentA, 31.09126351029606, 1e-9, 'current');
  close(result.endVoltageKV, 19.946, 1e-9, 'end voltage');
  close(result.endDropPercent, 0.26999999999999247, 1e-9, 'end drop');
  close(result.totalLossKW, 2.320000000000001, 1e-9, 'loss');
});

test('feeder without loads stays at source voltage and reports no stress', () => {
  const result = analyzeFeeder({
    sourceVoltageKV: 20,
    sections: [{ lengthKm: 1, rOhmPerKm: 0.32, xOhmPerKm: 0.35 }],
    loads: [],
  });

  assert.equal(result.totalPKW, 0);
  assert.equal(result.totalLossKW, 0);
  assert.equal(result.endDropPercent, 0);
  close(result.endVoltageKV, 20, 1e-12, 'end voltage');
  assert.ok(result.observations.every((observation) => observation.title.length > 0));
});

test('observations flag the voltage drop above the warning threshold', () => {
  const result = analyzeFeeder({
    sourceVoltageKV: 20,
    sections: [{ lengthKm: 12, rOhmPerKm: 0.45, xOhmPerKm: 0.4 }],
    loads: [{ node: 1, pKW: 10000, qKvar: 4800 }],
    voltageDropWarningPercent: 5,
  });

  const dropNote = result.observations.find((observation) => observation.title === 'افت ولتاژ انتهای فیدر');
  assert.ok(dropNote);
  assert.equal(dropNote.level, 'warn');
});

test('invalid feeder inputs are rejected instead of silently producing numbers', () => {
  assert.throws(
    () => analyzeFeeder({ ...DEFAULT_INPUT, sections: [] }),
    /حداقل یک قطعه خط/
  );
  assert.throws(
    () => analyzeFeeder({ ...DEFAULT_INPUT, sourceVoltageKV: 0 }),
    /ولتاژ ابتدای فیدر/
  );
  assert.throws(
    () =>
      analyzeFeeder({
        ...DEFAULT_INPUT,
        loads: [{ node: 9, pKW: 10, qKvar: 1 }],
      }),
    /گره بار/
  );
  assert.throws(
    () =>
      analyzeFeeder({
        ...DEFAULT_INPUT,
        sections: [{ lengthKm: 0, rOhmPerKm: 0.32, xOhmPerKm: 0.35 }],
      }),
    /طول قطعه/
  );
  assert.throws(
    () =>
      analyzeFeeder({
        ...DEFAULT_INPUT,
        loads: [{ node: 1, pKW: -5, qKvar: 1 }],
      }),
    /توان اکتیو/
  );
});

test('MV estimate from an LV reading uses the transformer ratio and its validity flag', () => {
  const atTransformer = estimateMvFromLv({
    measuredLVVoltageV: 410,
    transformerHVVoltageKV: 20,
    transformerLVVoltageV: 400,
    measurementLocation: 'transformer-terminals',
  });
  close(atTransformer.estimatedMVVoltageKV, 20.5, 1e-9, 'estimate');
  assert.equal(atTransformer.validForMVBusMeasurement, true);

  const remote = estimateMvFromLv({
    measuredLVVoltageV: 410,
    transformerHVVoltageKV: 20,
    transformerLVVoltageV: 400,
    measurementLocation: 'remote-customer',
  });
  assert.equal(remote.validForMVBusMeasurement, false);
  assert.match(remote.accuracyWarning, /افت شبکه فشار ضعیف/);

  assert.throws(
    () =>
      estimateMvFromLv({
        measuredLVVoltageV: 0,
        transformerHVVoltageKV: 20,
        transformerLVVoltageV: 400,
        measurementLocation: 'transformer-terminals',
      }),
    /ولتاژ اندازه‌گیری‌شده/
  );
});

test('formula version is reported alongside the results', () => {
  assert.equal(FEEDER_FORMULA_VERSION, '0.1.0');
});
