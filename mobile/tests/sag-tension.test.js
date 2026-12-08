import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONDUCTORS,
  calculatePoleMechanics,
} from '../src/features/technical-tools/services/pole-mechanical.service.ts';
import {
  DEFAULT_EDS_PERCENT,
  SAG_TABLE_TEMPERATURES,
  calculateSagTension,
} from '../src/features/technical-tools/services/sag-tension.service.ts';

function approx(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

const BASE = {
  conductorKey: 'lv1',
  spanM: 40,
  temperatureC: 15,
  windSpeedMs: 25,
};

test('sag and tension match the pole check, which runs the same state equation', () => {
  const sag = calculateSagTension(BASE);
  const pole = calculatePoleMechanics({
    network: 'LV',
    conductorKey: 'lv1',
    poleKey: 'p1',
    poleType: 'susp',
    span: BASE.spanM,
    windSpeed: BASE.windSpeedMs,
    temperature: BASE.temperatureC,
    lineAngle: 0,
  });

  approx(sag.tensionDaN, pole.tension);
  approx(sag.sagM, pole.sag);
  approx(sag.maxSagM, pole.maxSag);
  approx(sag.baseTensionDaN, pole.baseTension);
  approx(sag.stressDaNPerMm2, pole.stress);
});

test('the base state is EDS of UTS at 15 °C and its sag follows W·L²/8T', () => {
  const conductor = CONDUCTORS.lv1;
  const result = calculateSagTension({ ...BASE, windSpeedMs: 0, edsPercent: DEFAULT_EDS_PERCENT });

  approx(result.baseTensionDaN, (DEFAULT_EDS_PERCENT / 100) * conductor.uts);
  approx(result.tensionDaN, result.baseTensionDaN, 1e-5);

  const weight = conductor.weight * 0.981;
  const expectedSag = (weight * BASE.spanM * BASE.spanM) / (8 * result.tensionDaN);
  approx(result.sagM, expectedSag);
  approx(result.baseSagM, expectedSag);

  const row15 = result.sagTable.find((row) => row.temperatureC === 15);
  assert.ok(row15, 'the sag table holds the reference temperature');
  approx(row15.sagM, expectedSag);
});

test('sag rises with temperature and falls with wind, and the table is complete', () => {
  const cold = calculateSagTension({ ...BASE, temperatureC: 0, windSpeedMs: 0 });
  const warm = calculateSagTension({ ...BASE, temperatureC: 25, windSpeedMs: 0 });
  const hot = calculateSagTension({ ...BASE, temperatureC: 50, windSpeedMs: 0 });
  const hotWithWind = calculateSagTension({ ...BASE, temperatureC: 50, windSpeedMs: 30 });

  assert.ok(cold.sagM < warm.sagM, 'a hotter conductor sags more');
  assert.ok(warm.sagM < hot.sagM, 'the 50 °C sag is the largest');
  assert.ok(hotWithWind.tensionDaN > hot.tensionDaN, 'wind raises the tension');
  assert.ok(hotWithWind.sagM < hot.sagM, 'wind reduces the sag');

  approx(hot.sagM, hot.maxSagM, 1e-5);
  assert.deepEqual(
    hot.sagTable.map((row) => row.temperatureC),
    SAG_TABLE_TEMPERATURES
  );
  assert.ok(hot.sagTable.every((row) => row.sagM > 0 && row.tensionDaN > 0));

  // A higher EDS string pulls the conductor tighter and reduces the sag.
  const tight = calculateSagTension({ ...BASE, temperatureC: 15, windSpeedMs: 0, edsPercent: 30 });
  assert.ok(tight.tensionDaN > warm.tensionDaN);
  assert.ok(tight.sagM < warm.sagM);
  assert.ok(warm.utsUsagePercent > 0 && warm.utsUsagePercent < 100);
});

test('invalid sag inputs are rejected with a Persian message', () => {
  assert.throws(() => calculateSagTension({ ...BASE, spanM: 0 }), /طول اسپن/);
  assert.throws(() => calculateSagTension({ ...BASE, spanM: Number.NaN }), /طول اسپن/);
  assert.throws(() => calculateSagTension({ ...BASE, windSpeedMs: -1 }), /سرعت باد/);
  assert.throws(() => calculateSagTension({ ...BASE, edsPercent: 60 }), /EDS/);
  assert.throws(() => calculateSagTension({ ...BASE, temperatureC: Number.NaN }), /دما/);
});
