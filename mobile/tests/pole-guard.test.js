import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePoleMechanics, classifyUtilization, classifyWind, classifyClearance } from '../src/features/technical-tools/services/pole-mechanical.service.ts';

const BASE = { network: 'LV', conductorKey: 'lv1', poleKey: 'p1', poleType: 'susp', span: 40, windSpeed: 25, temperature: 15, lineAngle: 0 };

test('non-finite or absurd temperature is rejected', () => {
  assert.throws(() => calculatePoleMechanics({ ...BASE, temperature: NaN }), /دما/);
  assert.throws(() => calculatePoleMechanics({ ...BASE, temperature: Infinity }), /دما/);
  assert.throws(() => calculatePoleMechanics({ ...BASE, temperature: 500 }), /دما/);
});
test('angle pole needs a finite angle between 0 and 180', () => {
  assert.throws(() => calculatePoleMechanics({ ...BASE, poleType: 'angle', lineAngle: NaN }), /زاویه/);
  assert.throws(() => calculatePoleMechanics({ ...BASE, poleType: 'angle', lineAngle: -5 }), /زاویه/);
  assert.doesNotThrow(() => calculatePoleMechanics({ ...BASE, poleType: 'angle', lineAngle: 30 }));
});
test('span and wind limits are enforced', () => {
  assert.throws(() => calculatePoleMechanics({ ...BASE, span: Infinity }), /اسپن/);
  assert.throws(() => calculatePoleMechanics({ ...BASE, span: 5000 }), /اسپن/);
  assert.throws(() => calculatePoleMechanics({ ...BASE, windSpeed: 400 }), /باد/);
});
test('NaN never reads as ideal', () => {
  assert.equal(classifyUtilization(NaN), 3);
  assert.equal(classifyWind(NaN), 2);
  assert.equal(classifyClearance(NaN, 5.5), 2);
});
test('every normal combination still gives a finite result', () => {
  for (const conductorKey of ['lv1', 'lv2', 'mv1', 'mv2', 'mv3']) {
    for (const poleKey of ['p1', 'p2', 'p3', 'p4', 'p5']) {
      for (const poleType of ['susp', 'angle', 'dead']) {
        for (const temperature of [-20, 0, 15, 40, 50]) {
          for (const windSpeed of [0, 25, 40]) {
            for (const span of [20, 40, 80, 150]) {
              const network = conductorKey.startsWith('lv') ? 'LV' : 'MV';
              let r;
              try { r = calculatePoleMechanics({ network, conductorKey, poleKey, poleType, span, windSpeed, temperature, lineAngle: 20 }); }
              catch (e) { assert.match(String(e.message), /همگرا|معتبر|اسپن|دما|باد|زاویه/); continue; }
              assert.ok(Number.isFinite(r.stress) && r.stress < 99);
              assert.ok(Number.isFinite(r.utilization));
            }
          }
        }
      }
    }
  }
});
