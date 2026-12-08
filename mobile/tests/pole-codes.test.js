import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_CODE_NOTE,
  POLE_CODE_DISCLAIMER,
  POLE_CODE_LENGTHS,
  POLE_CODE_STRENGTHS,
  POLE_CONICITY_MM_PER_M,
  buildPoleCodeTable,
  filterPoleCodes,
  formatCalculationCode,
  normalizeDigits,
} from '../src/features/technical-tools/services/pole-codes.service.ts';

const table = buildPoleCodeTable();

test('the pole code table covers every length × strength once', () => {
  assert.equal(table.length, POLE_CODE_LENGTHS.length * POLE_CODE_STRENGTHS.length);
  assert.equal(new Set(table.map((record) => record.calculationCode)).size, table.length);
  assert.ok(table.every((record) => record.conicityMmPerM === POLE_CONICITY_MM_PER_M));
  assert.ok(table.every((record) => record.buttDiameterMm > record.tipDiameterMm));
  assert.ok(table.every((record) => record.freeHeightM > 0));
  assert.equal(formatCalculationCode(12, 400), '12/400');
});

test('the calculation code is kept separate from the official code', () => {
  // The tool never invents an official factory/utility code: the field stays
  // empty and the disclaimer says so in plain language.
  assert.ok(table.every((record) => record.officialCode === null));
  assert.ok(table.every((record) => record.calculationCode === `${record.lengthM}/${record.strengthDaN}`));
  assert.ok(POLE_CODE_DISCLAIMER.includes('رسمی'));
  assert.ok(POLE_CODE_DISCLAIMER.includes('نیست'));
  assert.ok(OFFICIAL_CODE_NOTE.includes('کاتالوگ سازنده'));
});

test('a 12/400 pole has the geometry of the taper model used by the pit tool', () => {
  const record = table.find((item) => item.calculationCode === '12/400');
  assert.ok(record);

  // Tip 0.15 m + 0.00005 m/daN → 170 mm; 15 mm/m over 12 m adds 180 mm.
  assert.equal(record.tipDiameterMm, 170);
  assert.equal(record.buttDiameterMm, 350);
  assert.equal(record.embedmentM, 1.8);
  assert.equal(record.freeHeightM, 10.2);
  assert.equal(record.usage.length > 0, true);
});

test('search accepts Latin and Persian digits and filters one length', () => {
  assert.equal(filterPoleCodes(table, { query: '12/400' }).length, 1);
  assert.equal(filterPoleCodes(table, { query: '۱۲/۴۰۰' }).length, 1);
  assert.equal(filterPoleCodes(table, { query: '400' }).length, POLE_CODE_LENGTHS.length);
  assert.equal(filterPoleCodes(table, { lengthM: 9 }).length, POLE_CODE_STRENGTHS.length);
  assert.equal(filterPoleCodes(table, { lengthM: 9, query: '400' }).length, 1);
  assert.equal(filterPoleCodes(table, { query: 'ناموجود' }).length, 0);
  assert.equal(filterPoleCodes(table, {}).length, table.length);

  assert.equal(normalizeDigits(' ۱۲ / ۴۰۰ '), '12/400');
  assert.equal(normalizeDigits('١٢/٤٠٠'), '12/400');
});
