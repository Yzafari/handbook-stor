import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSagTension,
  WIND_SWING_ANGLE_LIMIT_DEG,
} from '../src/features/technical-tools/services/sag-tension.service.ts';
import { POLE_LIST, getPole, createManualPole } from '../src/features/technical-tools/services/poleCatalog.ts';
import { getConductor } from '../src/features/technical-tools/services/conductorCatalog.ts';

function approx(actual, expected, tolerance = 0.02) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `expected ${expected}, received ${actual}`
  );
}

const CONDUCTOR = 'abc_3x70_54_6';

test('without a pole, only the conductor is checked and the warning is shown', () => {
  const result = calculateSagTension({
    conductorKey: CONDUCTOR,
    spanM: 80,
    temperatureC: 25,
    windSpeedMs: 20,
  });

  assert.equal(result.poleSelected, false);
  assert.equal(result.poleCheck, null);
  assert.equal(result.clearanceCheck, null);
  assert.ok(['conductor_ok', 'conductor_out'].includes(result.overall.code));
  assert.ok(result.overall.label.startsWith('هادی: '));
  assert.ok(result.warnings.some((w) => w.includes('کنترل پایه، اسپن مجاز و حریم انجام نشده است')));
  assert.ok(result.warnings.some((w) => w.includes('کنترل پایه انجام نشد')));
  // Swing is still computed without a pole.
  assert.ok(result.windSwing.swingAngleDeg > 0);
  assert.ok(result.windSwing.lateralSwingM > 0);
});

test('wind swing follows q = 0.5·rho·V² and tan(phi) = w_wind / w', () => {
  const result = calculateSagTension({
    conductorKey: CONDUCTOR,
    spanM: 40,
    temperatureC: 25,
    windSpeedMs: 20,
  });
  const conductor = getConductor(CONDUCTOR);
  const q = (0.5 * 1.225 * 20 * 20) / 9.80665;
  const windPerMetre = q * 1.0 * (conductor.diameter / 1000);
  const angle = (Math.atan2(windPerMetre, conductor.weight) * 180) / Math.PI;

  approx(result.windSwing.pressureDaNPerM2, q, 1e-6);
  approx(result.windSwing.windPerMetreDaN, windPerMetre, 1e-6);
  approx(result.windSwing.swingAngleDeg, angle, 1e-6);
  approx(
    result.windSwing.lateralSwingM,
    (windPerMetre * 40 * 40) / (8 * result.tensionDaN),
    1e-6
  );
  assert.ok(result.windSwing.swingAngleDeg > 35, 'a 20 m/s wind swings ABC about 40 degrees');
  assert.equal(result.windSwing.angleLimitDeg, WIND_SWING_ANGLE_LIMIT_DEG);
});

test('an 80 m span of 3x70+54.6 ABC is out of code even with a 9/400 pole', () => {
  const result = calculateSagTension({
    conductorKey: CONDUCTOR,
    spanM: 80,
    temperatureC: 25,
    windSpeedMs: 20,
    pole: { poleId: 'concrete_9_400', supportType: 'dead', guyType: 'none' },
  });

  assert.equal(result.maxSpanM, 40);
  assert.equal(result.spanStatus, 'over');
  assert.equal(result.overall.code, 'out');
  assert.equal(result.overall.label, 'خارج از ضابطه');
  assert.ok(result.overall.reasons.some((r) => r.includes('بیش از حد مجاز کابل خودنگهدار')));
  assert.ok(result.poleCheck, 'pole check is present');
  // Terminal pole without guy: unbalanced tension T (ABC bundle = 1 conductor string).
  approx(result.poleCheck.unbalancedForceDaN, result.tensionDaN, 1e-6);
  approx(
    result.poleCheck.unbalancedMomentDaNm,
    result.tensionDaN * result.poleCheck.attachmentHeightM,
    1e-6
  );
  approx(
    result.poleCheck.totalMomentDaNm,
    result.poleCheck.windMomentConductorDaNm +
      result.poleCheck.windMomentPoleDaNm +
      result.poleCheck.unbalancedMomentDaNm,
    1e-6
  );
  assert.ok(result.poleCheck.utilizationPercent > 100, '9/400 pole is over capacity');
  assert.equal(result.poleCheck.status, 'over');
});

test('a short span with a 9/400 pole passes the span and clearance checks', () => {
  const result = calculateSagTension({
    conductorKey: CONDUCTOR,
    spanM: 35,
    temperatureC: 25,
    windSpeedMs: 0,
    pole: { poleId: 'concrete_9_400', supportType: 'susp', guyType: 'none' },
  });

  assert.equal(result.spanStatus, 'ok');
  assert.ok(result.clearanceCheck);
  assert.equal(result.clearanceCheck.minClearanceM, 5.5);
  approx(
    result.clearanceCheck.clearanceM,
    result.poleCheck.attachmentHeightM - result.maxSagM,
    1e-6
  );
  assert.equal(result.clearanceCheck.status, 'ok');
  assert.equal(result.poleCheck.unbalancedForceDaN, 0, 'straight suspension pole has no unbalanced tension');
});

test('angle pole unbalanced force is 2·T·sin(theta/2) and guy state reduces the moment', () => {
  const base = {
    conductorKey: CONDUCTOR,
    spanM: 35,
    temperatureC: 25,
    windSpeedMs: 0,
  };
  const angle = calculateSagTension({
    ...base,
    pole: { poleId: 'concrete_9_400', supportType: 'angle', lineAngleDeg: 30, guyType: 'none' },
  });
  approx(
    angle.poleCheck.unbalancedForceDaN,
    2 * angle.tensionDaN * Math.sin((30 * Math.PI) / 360),
    1e-6
  );
  const guyed = calculateSagTension({
    ...base,
    pole: { poleId: 'concrete_9_400', supportType: 'angle', lineAngleDeg: 30, guyType: 'guy' },
  });
  assert.ok(guyed.poleCheck.unbalancedMomentDaNm < angle.poleCheck.unbalancedMomentDaNm);
  assert.ok(guyed.poleCheck.totalMomentDaNm < angle.poleCheck.totalMomentDaNm);
});

test('wind formulas match the 3x70+54.6 example at 20 m/s and phase factor is explicit', () => {
  const conductor = getConductor(CONDUCTOR);
  assert.equal(conductor.windedConductors, 1, 'ABC 3x70+54.6 is one cable/bundle');
  assert.equal(getConductor('acsr_dog').windedConductors, 3, 'bare ACSR line has three phase conductors');

  const result = calculateSagTension({
    conductorKey: CONDUCTOR,
    spanM: 80,
    temperatureC: 25,
    windSpeedMs: 20,
    pole: { poleId: 'concrete_9_400', supportType: 'dead', guyType: 'none' },
  });

  // q = 0.5 * 1.225 * 20^2 / 9.80665 = 24.983 daN/m2
  approx(result.windSwing.pressureDaNPerM2, 24.983047217959246, 1e-6);
  // w_wind = q * Cd(1.0) * d(0.036 m) = 0.882 daN/m
  approx(result.windSwing.windPerMetreDaN, 0.8993896998465329, 1e-6);
  approx(result.windSwing.swingAngleDeg, (Math.atan2(0.8993896998465329, 1.04) * 180) / Math.PI, 1e-6);
  assert.ok(Math.abs(result.windSwing.swingAngleDeg - 40.85) < 0.2);
  // Pole wind force F_wc = w_wind * span * windedConductors (1 for ABC).
  approx(result.endPoleCheck.windMomentConductorDaNm, 0.8993896998465329 * 80 * 1 * result.endPoleCheck.attachmentHeightM, 0.01);
});

test('start and end poles are checked separately and the critical pole is shown', () => {
  const result = calculateSagTension({
    conductorKey: 'acsr_dog',
    spanM: 60,
    temperatureC: 25,
    windSpeedMs: 20,
    startPole: { poleId: 'concrete_12_600', supportType: 'susp', guyType: 'none' },
    endPole: { poleId: 'concrete_9_400', supportType: 'dead', guyType: 'none' },
  });

  assert.ok(result.startPoleCheck);
  assert.ok(result.endPoleCheck);
  assert.equal(result.startPoleCheck.side, 'start');
  assert.equal(result.endPoleCheck.side, 'end');
  assert.ok(result.endPoleCheck.utilizationPercent > result.startPoleCheck.utilizationPercent);
  assert.equal(result.criticalPole.side, 'end');
  assert.equal(result.poleCheck, result.endPoleCheck);
  assert.ok(result.overall.reasons.some((reason) => reason.includes('پایه انتهای اسپن')));

  // Bare ACSR line: three phase conductors carry wind and tension load.
  approx(
    result.startPoleCheck.unbalancedForceDaN,
    0,
    1e-9
  );
  approx(result.endPoleCheck.unbalancedForceDaN, result.tensionDaN * 3, 1e-6);
});

test('pole catalogue has the required records and manual pole entry works', () => {
  const ids = POLE_LIST.map((pole) => pole.id);
  for (const id of [
    'concrete_9_200',
    'concrete_9_400',
    'concrete_9_600',
    'concrete_12_400',
    'concrete_12_600',
    'steel_tubular_9',
    'wood_9',
  ]) {
    assert.ok(ids.includes(id), `${id} is in data/poles.json`);
  }
  const pole = getPole('concrete_9_400');
  assert.equal(pole.allowableMomentDaNm, 2920);
  assert.equal(pole.effectiveHeightM, 7.3);
  const manual = createManualPole({ effectiveHeightM: 8, allowableMomentDaNm: 350 });
  assert.equal(manual.allowableMomentDaNm, 350);
  assert.throws(
    () => calculateSagTension({
      conductorKey: CONDUCTOR,
      spanM: 35,
      temperatureC: 25,
      windSpeedMs: 0,
      pole: { poleId: 'manual', supportType: 'susp' },
    }),
    /ارتفاع مفید پایه/
  );
});
