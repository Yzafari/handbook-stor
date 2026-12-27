/**
 * Sag and tension of one conductor span (the mechanical core of row 46–47 of
 * the standard sheet), exposed on its own so a linesman can size a span
 * without running the full pole check.
 *
 * The conductor table and the state equation are the same ones the pole check
 * uses (ported from the supplied simulator): parabolic sag, tension from the
 * conductor state equation at the entered temperature and wind, with the
 * initial state defined by an EDS percentage at 15 °C.
 *
 * Optional pole control adds wind swing, maximum span, clearance above ground
 * and overturning moment of the support pole at ground level.
 */

import {
  UTILIZATION_LABELS,
  classifyUtilization,
  type ConductorKey,
  type ConductorSpec,
} from './pole-mechanical.service.ts';
import { getConductor } from './conductorCatalog.ts';
import { createManualPole, getPole, type PoleSpec } from './poleCatalog.ts';
import { buildCsvDocument, csvNumber } from '../utils/csv.ts';

/** Temperatures of the sag table, °C. */
export const SAG_TABLE_TEMPERATURES = [0, 15, 25, 40, 50];

/** Base tension as a share of the ultimate strength, at 15 °C and no wind. */
export const DEFAULT_EDS_PERCENT = 20;

export const SAG_REFERENCE_TEMPERATURE_C = 15;

/** Drag coefficient 1.0 for a stranded conductor, 0.0625 = 1/16 (ρ·Cd/2). */
const WIND_PRESSURE_FACTOR = 0.5 * 1.225 / 9.80665;

/** Air density, kg/m³. */
export const AIR_DENSITY_KG_M3 = 1.225;
/** Dynamic wind pressure factor in daN/m²: 0.5·ρ/10 = 0.06125. */
const WIND_PRESSURE_Q_FACTOR = 0.5 * 1.225 / 9.80665;
/** Drag coefficient of the conductor / cable bundle. */
export const WIND_DRAG_COEFFICIENT = 1.0;
/** Drag coefficient of a round pole. */
export const POLE_DRAG_COEFFICIENT = 0.7;

/** Maximum allowed wind swing angle, degrees. */
export const WIND_SWING_ANGLE_LIMIT_DEG = 45;
/** Maximum allowed lateral swing at mid-span, m. */
export const WIND_SWING_DISPLACEMENT_LIMIT_M = 2.5;
/** Maximum allowed sag as a percentage of the span. */
export const DEFAULT_MAX_SAG_PERCENT = 2;
/** Allowable tension as a percentage of the ultimate strength. */
export const ALLOWABLE_UTS_USAGE_PERCENT = 50;

export type SupportType = 'susp' | 'angle' | 'dead';
export type GuyType = 'none' | 'guy' | 'double' | 'spindle';
export type CheckStatus = 'ok' | 'near' | 'over';
export type OverallCode = 'ok' | 'review' | 'out' | 'conductor_ok' | 'conductor_out';

export const SUPPORT_TYPE_LABELS: Record<SupportType, string> = {
  susp: 'عبوری (Suspension/Straight)',
  angle: 'زاویه‌دار (Angle)',
  dead: 'انتهایی / دِداند (Dead-end/Terminal)',
};

export const GUY_LABELS: Record<GuyType, string> = {
  none: 'بدون مهار',
  guy: 'با گای و مهار',
  double: 'دابل‌پل',
  spindle: 'اسپیندل',
};

/** Share of the unbalanced-tension moment left on the pole for each guying state. */
export const GUY_FACTORS: Record<GuyType, number> = {
  none: 1,
  guy: 0.6,
  double: 0.35,
  spindle: 0.8,
};

export const CHECK_STATUS_LABELS: Record<CheckStatus, string> = {
  ok: 'مجاز',
  near: 'نزدیک حد',
  over: 'خارج از حد',
};

export const POLE_STATUS_LABELS: Record<CheckStatus, string> = {
  ok: 'ظرفیت کافی',
  near: 'نزدیک حد',
  over: 'خارج از ظرفیت',
};

export const POLE_SIDE_LABELS: Record<'start' | 'end', string> = {
  start: 'پایه ابتدای اسپن',
  end: 'پایه انتهای اسپن',
};

export type SagPoleInput = {
  /** Pole id from data/poles.json, or 'manual'. */
  poleId: string;
  supportType: SupportType;
  /** Line deviation angle, degrees (used by angle poles). */
  lineAngleDeg?: number;
  guyType?: GuyType;
  /** Attachment height of the cable above ground, m. Defaults to effective height. */
  attachmentHeightM?: number;
  /** Optional manual overrides of the catalogue pole. */
  effectiveHeightM?: number;
  allowableMomentDaNm?: number;
  topDiameterMm?: number;
  bottomDiameterMm?: number;
  weightDaN?: number;
};

export type SagTensionInput = {
  conductorKey: ConductorKey;
  /** Optional manual conductor that overrides the catalogue entry. */
  conductorOverride?: ConductorSpec;
  /** Span between the two support points, m. */
  spanM: number;
  temperatureC: number;
  windSpeedMs: number;
  /** Base tension at 15 °C as a percentage of UTS; default 20. */
  edsPercent?: number;
  /** Optional pole control. When omitted, only the conductor is calculated. */
  pole?: SagPoleInput | null;
  /** Optional pole at the start of the span. */
  startPole?: SagPoleInput | null;
  /** Optional pole at the end of the span. */
  endPole?: SagPoleInput | null;
  /** Optional override of the conductor maximum span, m. */
  maxSpanM?: number;
  /** Optional override of the minimum clearance above ground, m. */
  minClearanceM?: number;
  /** Optional override of the maximum sag percentage of span. */
  maxSagPercent?: number;
};

export type SagTableRow = {
  temperatureC: number;
  tensionDaN: number;
  sagM: number;
};

export type WindSwingResult = {
  /** Dynamic wind pressure q = 0.5·ρ·V², daN/m². */
  pressureDaNPerM2: number;
  dragCoefficient: number;
  /** Wind force per metre of conductor, daN/m. */
  windPerMetreDaN: number;
  /** Number of conductor strings carrying wind load (3 for bare 3-phase, 1 for one cable/bundle). */
  windedConductors: number;
  /** Swing angle from vertical, degrees. */
  swingAngleDeg: number;
  /** Approximate lateral displacement at mid-span, m. */
  lateralSwingM: number;
  angleLimitDeg: number;
  displacementLimitM: number;
  status: CheckStatus;
};

export type ClearanceCheck = {
  attachmentHeightM: number;
  maxSagM: number;
  clearanceM: number;
  minClearanceM: number;
  status: CheckStatus;
};

export type PoleCheckResult = {
  /** Side of the span this pole belongs to. */
  side: 'start' | 'end';
  sideLabel: string;
  pole: PoleSpec;
  supportType: SupportType;
  supportLabel: string;
  guyType: GuyType;
  guyLabel: string;
  attachmentHeightM: number;
  effectiveHeightM: number;
  allowableMomentDaNm: number;
  /** Wind moment from the conductor, daN·m. */
  windMomentConductorDaNm: number;
  /** Wind moment from the pole body, daN·m. */
  windMomentPoleDaNm: number;
  /** Unbalanced tension force, daN. */
  unbalancedForceDaN: number;
  /** Unbalanced tension moment after the guying factor, daN·m. */
  unbalancedMomentDaNm: number;
  totalMomentDaNm: number;
  utilizationPercent: number;
  status: CheckStatus;
  statusLabel: string;
  /** Approximate axial load: conductor weight over the span plus pole weight, daN. */
  axialLoadDaN: number;
};

export type OverallStatus = {
  code: OverallCode;
  label: string;
  reasons: string[];
};

export type CriticalPole = {
  side: 'start' | 'end';
  label: string;
  poleCheck: PoleCheckResult;
};

export type SagTensionResult = {
  conductor: ConductorSpec;
  spanM: number;
  temperatureC: number;
  windSpeedMs: number;
  edsPercent: number;
  /** Conductor weight per metre, daN/m. */
  weightPerMetre: number;
  /** Wind pressure, daN/m². */
  windPressure: number;
  /** Wind force per metre of conductor, daN/m. */
  windPerMetre: number;
  /** Base tension at EDS and 15 °C, daN. */
  baseTensionDaN: number;
  /** Base stress at EDS and 15 °C, daN/mm². */
  baseStressDaNPerMm2: number;
  tensionDaN: number;
  stressDaNPerMm2: number;
  /** Allowable stress (50% UTS), daN/mm². */
  allowableStressDaNPerMm2: number;
  /** Sag at the entered temperature and wind, m. */
  sagM: number;
  /** Sag at 50 °C and no wind, m. */
  maxSagM: number;
  /** Tension at 50 °C and no wind, daN. */
  maxSagTensionDaN: number;
  /** Sag at the base state (EDS, 15 °C, no wind), m. */
  baseSagM: number;
  /** Tension as a percentage of UTS. */
  utsUsagePercent: number;
  /** Sag at each temperature of SAG_TABLE_TEMPERATURES, no wind. */
  sagTable: SagTableRow[];
  /** True when pole control was done. */
  poleSelected: boolean;
  maxSpanM: number;
  minClearanceM: number;
  maxSagPercent: number;
  spanPercent: number;
  spanStatus: CheckStatus;
  /** Worst-case sag (50 °C, no wind) as a percentage of the span. */
  sagPercent: number;
  sagStatus: CheckStatus;
  stressStatus: CheckStatus;
  utsStatus: CheckStatus;
  utsAllowedPercent: number;
  windSwing: WindSwingResult;
  clearanceCheck: ClearanceCheck | null;
  /** Critical pole among the checked poles (alias of criticalPole.poleCheck). */
  poleCheck: PoleCheckResult | null;
  startPoleCheck: PoleCheckResult | null;
  endPoleCheck: PoleCheckResult | null;
  criticalPole: CriticalPole | null;
  overall: OverallStatus;
  warnings: string[];
};

function positive(value: number, name: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new RangeError(`${name} باید عددی بزرگ‌تر از صفر باشد.`);
  }
  return parsed;
}

function classifyRatio(ratio: number, nearLimit = 0.7): CheckStatus {
  if (!Number.isFinite(ratio)) return 'over';
  if (ratio > 1) return 'over';
  if (ratio >= nearLimit) return 'near';
  return 'ok';
}

function resolvePole(input: SagPoleInput): PoleSpec {
  let base: PoleSpec;
  if (input.poleId === 'manual') {
    if (!Number.isFinite(input.effectiveHeightM) || (input.effectiveHeightM as number) <= 0) {
      throw new Error('ارتفاع مفید پایه باید عددی بزرگ‌تر از صفر باشد.');
    }
    base = createManualPole({
      effectiveHeightM: input.effectiveHeightM ?? NaN,
      allowableMomentDaNm: input.allowableMomentDaNm ?? NaN,
      topDiameterMm: input.topDiameterMm,
      bottomDiameterMm: input.bottomDiameterMm,
      weightDaN: input.weightDaN,
    });
  } else {
    const found = getPole(input.poleId);
    if (!found) throw new Error('پایه انتخاب‌شده شناخته نشد.');
    base = found;
  }

  return {
    ...base,
    effectiveHeightM:
      Number(input.effectiveHeightM) > 0 ? Number(input.effectiveHeightM) : base.effectiveHeightM,
    allowableMomentDaNm:
      Number(input.allowableMomentDaNm) > 0
        ? Number(input.allowableMomentDaNm)
        : base.allowableMomentDaNm,
    topDiameterMm:
      Number(input.topDiameterMm) > 0 ? Number(input.topDiameterMm) : base.topDiameterMm,
    bottomDiameterMm:
      Number(input.bottomDiameterMm) > 0 ? Number(input.bottomDiameterMm) : base.bottomDiameterMm,
    weightDaN: Number(input.weightDaN) > 0 ? Number(input.weightDaN) : base.weightDaN,
  };
}

/**
 * Conductor state at a temperature and wind speed, from the same equation as
 * the pole check: tension is the positive root of
 * σ²(σ + αE(t−15) + C − σ0) − (w²L²E)/24 = 0, found by bisection.
 */
function stateAt(options: {
  conductor: ConductorSpec;
  spanM: number;
  temperatureC: number;
  windSpeedMs: number;
  baseStress: number;
}): { stress: number; windPressure: number; windPerMetre: number } {
  const { conductor, spanM, temperatureC, windSpeedMs, baseStress } = options;
  const weight = conductor.weight;
  const unitWeight = weight / conductor.area;
  const elasticModulus = conductor.elasticModulus;
  const stateConstant =
    (unitWeight * unitWeight * spanM * spanM * elasticModulus) / (24 * baseStress * baseStress);

  const windPressure = WIND_PRESSURE_FACTOR * windSpeedMs * windSpeedMs;
  const windPerMetre = (windPressure * conductor.diameter) / 1000;
  const combined = Math.hypot(weight, windPerMetre) / conductor.area;
  const equation = (stress: number) =>
    stress *
      stress *
      (stress +
        conductor.expansion * elasticModulus * (temperatureC - SAG_REFERENCE_TEMPERATURE_C) +
        stateConstant -
        baseStress) -
    (combined * combined * spanM * spanM * elasticModulus) / 24;

  let low = 0.001;
  let high = 100;

  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (equation(mid) > 0) high = mid;
    else low = mid;
  }

  return { stress: (low + high) / 2, windPressure, windPerMetre };
}

function evaluatePole(options: {
  poleInput: SagPoleInput;
  side: 'start' | 'end';
  conductor: ConductorSpec;
  tension: number;
  spanM: number;
  windPressureQ: number;
  windPerMetreQ: number;
  weightPerMetre: number;
}): PoleCheckResult {
  const {
    poleInput,
    side,
    conductor,
    tension,
    spanM,
    windPressureQ,
    windPerMetreQ,
    weightPerMetre,
  } = options;

  if (!['susp', 'angle', 'dead'].includes(poleInput.supportType)) {
    throw new Error('نوع تکیه‌گاه پایه شناخته نشد.');
  }
  const guyType: GuyType = poleInput.guyType ?? 'none';
  if (!['none', 'guy', 'double', 'spindle'].includes(guyType)) {
    throw new Error('وضعیت مهار پایه شناخته نشد.');
  }
  if (poleInput.supportType === 'angle') {
    const angle = Number(poleInput.lineAngleDeg ?? 0);
    if (!Number.isFinite(angle) || angle <= 0 || angle >= 180) {
      throw new RangeError('زاویه انحراف پایه باید بین ۰ و ۱۸۰ درجه باشد.');
    }
  }

  const pole = resolvePole(poleInput);
  const effectiveHeightM = pole.effectiveHeightM;
  const attachmentHeightM =
    Number(poleInput.attachmentHeightM) > 0 ? Number(poleInput.attachmentHeightM) : effectiveHeightM;

  // Number of conductor strings carrying wind: 1 for one ABC/covered bundle, 3 for bare 3-phase.
  const windedConductors = conductor.windedConductors ?? conductor.circuits;
  const lineAngleRad =
    poleInput.supportType === 'angle' ? ((Number(poleInput.lineAngleDeg) || 0) * Math.PI) / 180 : 0;

  // Overturning moment at ground level. Adjacent half-spans are equal to the
  // entered span, so L_eq = (L1 + L2) / 2 = spanM.
  // F_wc = w_wind · L_eq · windedConductors, M_wc = F_wc · h_attach.
  const windForceConductor = windPerMetreQ * spanM * windedConductors;
  const windMomentConductor = windForceConductor * attachmentHeightM;
  const averageDiameterM = (pole.topDiameterMm + pole.bottomDiameterMm) / 2 / 1000;
  // M_wp = q · Cd_pole · d_avg · h_eff² / 2.
  const windMomentPole =
    (windPressureQ * POLE_DRAG_COEFFICIENT * averageDiameterM * effectiveHeightM * effectiveHeightM) /
    2;
  let unbalancedForce = 0;
  if (poleInput.supportType === 'dead') unbalancedForce = tension * windedConductors;
  else if (poleInput.supportType === 'angle') {
    unbalancedForce = 2 * tension * Math.sin(lineAngleRad / 2) * windedConductors;
  }
  const unbalancedMoment = unbalancedForce * attachmentHeightM * GUY_FACTORS[guyType];
  const totalMoment = windMomentConductor + windMomentPole + unbalancedMoment;
  const allowableMoment = pole.allowableMomentDaNm;
  const momentRatio = allowableMoment > 0 ? totalMoment / allowableMoment : Number.POSITIVE_INFINITY;
  const poleStatus = classifyRatio(momentRatio, 0.7);
  const axialLoad = weightPerMetre * spanM * windedConductors + pole.weightDaN;

  return {
    side,
    sideLabel: POLE_SIDE_LABELS[side],
    pole,
    supportType: poleInput.supportType,
    supportLabel: SUPPORT_TYPE_LABELS[poleInput.supportType],
    guyType,
    guyLabel: GUY_LABELS[guyType],
    attachmentHeightM,
    effectiveHeightM,
    allowableMomentDaNm: allowableMoment,
    windMomentConductorDaNm: windMomentConductor,
    windMomentPoleDaNm: windMomentPole,
    unbalancedForceDaN: unbalancedForce,
    unbalancedMomentDaNm: unbalancedMoment,
    totalMomentDaNm: totalMoment,
    utilizationPercent: momentRatio * 100,
    status: poleStatus,
    statusLabel: POLE_STATUS_LABELS[poleStatus],
    axialLoadDaN: axialLoad,
  };
}

export function calculateSagTension(input: SagTensionInput): SagTensionResult {
  const conductor = input.conductorOverride ?? getConductor(input.conductorKey);
  if (!conductor) throw new Error('هادی انتخاب‌شده شناخته نشد.');
  if (!conductor.calculable) {
    throw new Error('این کابل/هادی برای محاسبه فلش و کشش مشخصات مکانیکی کافی ندارد.');
  }

  const spanM = positive(input.spanM, 'طول اسپن');
  const edsPercent = input.edsPercent ?? DEFAULT_EDS_PERCENT;
  if (!Number.isFinite(edsPercent) || edsPercent < 5 || edsPercent > 50) {
    throw new RangeError('کشش مبنا (EDS) باید بین ۵ و ۵۰ درصد بار گسیختگی باشد.');
  }
  if (!Number.isFinite(input.windSpeedMs) || input.windSpeedMs < 0) {
    throw new RangeError('سرعت باد نمی‌تواند منفی باشد.');
  }
  if (!Number.isFinite(input.temperatureC)) {
    throw new RangeError('دما باید عددی معتبر باشد.');
  }

  const maxSpanM =
    Number(input.maxSpanM) > 0 ? Number(input.maxSpanM) : conductor.maxSpanM;
  const minClearanceM =
    Number(input.minClearanceM) > 0 ? Number(input.minClearanceM) : conductor.minClearanceM;
  const maxSagPercent =
    Number(input.maxSagPercent) > 0 ? Number(input.maxSagPercent) : DEFAULT_MAX_SAG_PERCENT;

  const weight = conductor.weight;
  const baseStress = ((edsPercent / 100) * conductor.uts) / conductor.area;
  const sagOf = (tension: number) => (weight * spanM * spanM) / (8 * tension);

  const state = stateAt({
    conductor,
    spanM,
    temperatureC: input.temperatureC,
    windSpeedMs: input.windSpeedMs,
    baseStress,
  });
  const baseState = stateAt({
    conductor,
    spanM,
    temperatureC: SAG_REFERENCE_TEMPERATURE_C,
    windSpeedMs: 0,
    baseStress,
  });
  const hotState = stateAt({
    conductor,
    spanM,
    temperatureC: 50,
    windSpeedMs: 0,
    baseStress,
  });

  const tension = state.stress * conductor.area;
  const baseTension = baseStress * conductor.area;
  const hotTension = hotState.stress * conductor.area;
  const sagM = sagOf(tension);
  const maxSagM = sagOf(hotTension);
  const allowableStress = (0.5 * conductor.uts) / conductor.area;
  const stressRatio = state.stress / allowableStress;
  const utsUsagePercent = (tension / conductor.uts) * 100;

  // Wind swing: q = 0.5·ρ·V² (daN/m²), w_wind = q·Cd·d, tan φ = w_wind / w.
  const windPressureQ = WIND_PRESSURE_Q_FACTOR * input.windSpeedMs * input.windSpeedMs;
  const windPerMetreQ = (windPressureQ * WIND_DRAG_COEFFICIENT * conductor.diameter) / 1000;
  const swingAngleDeg =
    windPerMetreQ > 0 ? (Math.atan2(windPerMetreQ, weight) * 180) / Math.PI : 0;
  const lateralSwingM =
    windPerMetreQ > 0 && tension > 0 ? (windPerMetreQ * spanM * spanM) / (8 * tension) : 0;
  const swingRatioAngle = swingAngleDeg / WIND_SWING_ANGLE_LIMIT_DEG;
  const swingRatioDisplacement = lateralSwingM / WIND_SWING_DISPLACEMENT_LIMIT_M;
  const swingStatus = classifyRatio(Math.max(swingRatioAngle, swingRatioDisplacement), 0.9);
  const windSwing: WindSwingResult = {
    pressureDaNPerM2: windPressureQ,
    dragCoefficient: WIND_DRAG_COEFFICIENT,
    windPerMetreDaN: windPerMetreQ,
    windedConductors: conductor.windedConductors ?? conductor.circuits,
    swingAngleDeg,
    lateralSwingM,
    angleLimitDeg: WIND_SWING_ANGLE_LIMIT_DEG,
    displacementLimitM: WIND_SWING_DISPLACEMENT_LIMIT_M,
    status: swingStatus,
  };

  const spanPercent = (spanM / maxSpanM) * 100;
  const spanStatus = classifyRatio(spanM / maxSpanM, 0.9);
  const sagPercent = (maxSagM / spanM) * 100;
  const sagStatus = classifyRatio(maxSagM / spanM / (maxSagPercent / 100), 0.9);
  const stressStatus = classifyRatio(stressRatio);
  const utsStatus = classifyRatio(utsUsagePercent / ALLOWABLE_UTS_USAGE_PERCENT, 0.9);

  let clearanceCheck: ClearanceCheck | null = null;
  let poleCheck: PoleCheckResult | null = null;
  let startPoleCheck: PoleCheckResult | null = null;
  let endPoleCheck: PoleCheckResult | null = null;
  let criticalPole: CriticalPole | null = null;
  let overall: OverallStatus;
  const warnings: string[] = [];

  const startPoleInput = input.startPole ?? null;
  const endPoleInput = input.endPole ?? input.pole ?? null;

  if (!startPoleInput && !endPoleInput) {
    const conductorAllowed = stressRatio <= 1 && utsUsagePercent <= ALLOWABLE_UTS_USAGE_PERCENT;
    const reasons: string[] = [];
    if (!conductorAllowed) {
      reasons.push(
        `تنش هادی (${state.stress.toFixed(2)} daN/mm²) از تنش مجاز (${allowableStress.toFixed(
          2
        )} daN/mm²) بیشتر است.`
      );
    }
    warnings.push('کنترل پایه، اسپن مجاز و حریم انجام نشده است.');
    warnings.push('کنترل پایه انجام نشد.');
    warnings.push(...reasons);
    overall = {
      code: conductorAllowed ? 'conductor_ok' : 'conductor_out',
      label: `هادی: ${conductorAllowed ? 'مجاز' : 'غیرمجاز'}`,
      reasons,
    };
  } else {
    const evaluate = (poleInput: SagPoleInput, side: 'start' | 'end'): PoleCheckResult =>
      evaluatePole({
        poleInput,
        side,
        conductor,
        tension,
        spanM,
        windPressureQ,
        windPerMetreQ,
        weightPerMetre: weight,
      });

    startPoleCheck = startPoleInput ? evaluate(startPoleInput, 'start') : null;
    endPoleCheck = endPoleInput ? evaluate(endPoleInput, 'end') : null;

    // The critical pole is the one with the highest moment utilization.
    let critical: { side: 'start' | 'end'; check: PoleCheckResult } | null = null;
    if (startPoleCheck) critical = { side: 'start', check: startPoleCheck };
    if (
      endPoleCheck &&
      (!critical || endPoleCheck.utilizationPercent >= critical.check.utilizationPercent)
    ) {
      critical = { side: 'end', check: endPoleCheck };
    }
    poleCheck = critical ? critical.check : null;
    criticalPole = critical
      ? {
          side: critical.side,
          label: POLE_SIDE_LABELS[critical.side],
          poleCheck: critical.check,
        }
      : null;

    const poles: { side: 'start' | 'end'; check: PoleCheckResult }[] = [];
    if (startPoleCheck) poles.push({ side: 'start', check: startPoleCheck });
    if (endPoleCheck) poles.push({ side: 'end', check: endPoleCheck });

    // Clearance is governed by the lowest attachment height among the checked poles.
    const governingPole = poles.reduce((lowest, current) =>
      current.check.attachmentHeightM < lowest.check.attachmentHeightM ? current : lowest
    );
    const clearanceM = governingPole.check.attachmentHeightM - maxSagM;
    const clearanceStatus: CheckStatus =
      clearanceM < minClearanceM
        ? 'over'
        : clearanceM < minClearanceM + 0.5
          ? 'near'
          : 'ok';
    clearanceCheck = {
      attachmentHeightM: governingPole.check.attachmentHeightM,
      maxSagM,
      clearanceM,
      minClearanceM,
      status: clearanceStatus,
    };

    const overReasons: string[] = [];
    const nearReasons: string[] = [];
    const pushCheck = (status: CheckStatus, overText: string, nearText: string): void => {
      if (status === 'over') overReasons.push(overText);
      else if (status === 'near') nearReasons.push(nearText);
    };

    pushCheck(
      stressStatus,
      `تنش هادی (${state.stress.toFixed(2)} daN/mm²) از تنش مجاز (${allowableStress.toFixed(
        2
      )} daN/mm²) بیشتر است.`,
      `تنش هادی به حد مجاز نزدیک است (${(stressRatio * 100).toFixed(0)}٪).`
    );
    pushCheck(
      utsStatus,
      `نسبت کشش به بار گسیختگی (${utsUsagePercent.toFixed(0)}٪) بیش از حد مجاز ${ALLOWABLE_UTS_USAGE_PERCENT}٪ است.`,
      `نسبت کشش به بار گسیختگی به حد مجاز نزدیک است (${utsUsagePercent.toFixed(0)}٪).`
    );
    pushCheck(
      spanStatus,
      conductor.category === 'ABC_LV'
        ? `اسپن بیش از حد مجاز کابل خودنگهدار: ${spanM.toFixed(0)} m > ${maxSpanM.toFixed(0)} m`
        : `اسپن بیش از حد مجاز هادی: ${spanM.toFixed(0)} m > ${maxSpanM.toFixed(0)} m`,
      `اسپن به حداکثر مجاز نزدیک است (${spanPercent.toFixed(0)}٪ از ${maxSpanM.toFixed(0)} m).`
    );
    pushCheck(
      sagStatus,
      `فلش ${sagPercent.toFixed(2)}٪ اسپن بیش از حد مجاز ${maxSagPercent}٪ است.`,
      `فلش به حد مجاز نزدیک است (${sagPercent.toFixed(2)}٪ اسپن).`
    );
    const swingOver: string[] = [];
    if (swingRatioAngle > 1) {
      swingOver.push(
        `زاویه نوسان باد ${swingAngleDeg.toFixed(0)}° بیش از حد مجاز ${WIND_SWING_ANGLE_LIMIT_DEG}° است.`
      );
    }
    if (swingRatioDisplacement > 1) {
      swingOver.push(
        `جابه‌جایی جانبی ${lateralSwingM.toFixed(2)} m بیش از حد مجاز ${WIND_SWING_DISPLACEMENT_LIMIT_M} m است.`
      );
    }
    if (swingOver.length > 0) overReasons.push(...swingOver);
    else if (swingStatus === 'near') {
      nearReasons.push('زاویه یا جابه‌جایی نوسان باد به حد مجاز نزدیک است.');
    }
    pushCheck(
      clearanceStatus,
      `فاصله از زمین ${clearanceM.toFixed(2)} m کمتر از حداقل حریم ${minClearanceM} m است.`,
      `فاصله از زمین به حداقل حریم نزدیک است (${clearanceM.toFixed(2)} m).`
    );

    for (const entry of poles) {
      const label = POLE_SIDE_LABELS[entry.side];
      const check = entry.check;
      pushCheck(
        check.status,
        `${label}: لنگر واژگونی پایه ${check.totalMomentDaNm.toFixed(0)} daN·m بیش از ظرفیت مجاز ${check.allowableMomentDaNm.toFixed(0)} daN·m است.`,
        `${label}: لنگر واژگونی پایه به ظرفیت مجاز نزدیک است (${check.utilizationPercent.toFixed(0)}٪).`
      );
    }

    const reasons = [...overReasons, ...nearReasons];
    warnings.push(...reasons);

    if (overReasons.length > 0) {
      overall = { code: 'out', label: 'خارج از ضابطه', reasons };
    } else if (nearReasons.length > 0) {
      overall = { code: 'review', label: 'نیاز به بازنگری', reasons };
    } else {
      overall = { code: 'ok', label: 'مطابق ضوابط', reasons: [] };
    }
  }

  return {
    conductor,
    spanM,
    temperatureC: input.temperatureC,
    windSpeedMs: input.windSpeedMs,
    edsPercent,
    weightPerMetre: weight,
    windPressure: state.windPressure,
    windPerMetre: state.windPerMetre,
    baseTensionDaN: baseTension,
    baseStressDaNPerMm2: baseStress,
    tensionDaN: tension,
    stressDaNPerMm2: state.stress,
    allowableStressDaNPerMm2: allowableStress,
    sagM,
    maxSagM,
    maxSagTensionDaN: hotTension,
    baseSagM: sagOf(baseState.stress * conductor.area),
    utsUsagePercent,
    sagTable: SAG_TABLE_TEMPERATURES.map((temperatureC) => {
      const row = stateAt({ conductor, spanM, temperatureC, windSpeedMs: 0, baseStress });
      const rowTension = row.stress * conductor.area;
      return { temperatureC, tensionDaN: rowTension, sagM: sagOf(rowTension) };
    }),
    poleSelected: Boolean(startPoleInput || endPoleInput),
    maxSpanM,
    minClearanceM,
    maxSagPercent,
    spanPercent,
    spanStatus,
    sagPercent,
    sagStatus,
    stressStatus,
    utsStatus,
    utsAllowedPercent: ALLOWABLE_UTS_USAGE_PERCENT,
    windSwing,
    clearanceCheck,
    poleCheck,
    startPoleCheck,
    endPoleCheck,
    criticalPole,
    overall,
    warnings,
  };
}

/**
 * Excel copy of one sag/tension run: the inputs, the result, the pole and
 * clearance check, the sag table at every listed temperature and the same
 * limitations the screen shows.
 */
export function buildSagTensionCsv(
  result: SagTensionResult,
  meta: { title: string; generatedAt?: Date }
): string {
  const stressLevel = classifyUtilization(result.stressDaNPerMm2 / result.allowableStressDaNPerMm2);

  const poleRowsFor = (check: PoleCheckResult, label?: string): string[][] => {
    const prefix = label ? `${label} — ` : '';
    return [
      [`${prefix}پایه`, check.pole.nameFa],
      [`${prefix}نوع تکیه‌گاه`, check.supportLabel],
      [`${prefix}وضعیت مهار`, check.guyLabel],
      [`${prefix}ارتفاع مفید پایه`, `${csvNumber(check.effectiveHeightM, 2)} m`],
      [`${prefix}ارتفاع نقطه اتصال کابل`, `${csvNumber(check.attachmentHeightM, 2)} m`],
      [`${prefix}ظرفیت خمشی مجاز پایه`, `${csvNumber(check.allowableMomentDaNm, 0)} daN·m`],
      [`${prefix}لنگر باد هادی`, `${csvNumber(check.windMomentConductorDaNm, 0)} daN·m`],
      [`${prefix}لنگر باد پایه`, `${csvNumber(check.windMomentPoleDaNm, 0)} daN·m`],
      [`${prefix}لنگر کشش نامتعادل`, `${csvNumber(check.unbalancedMomentDaNm, 0)} daN·m`],
      [`${prefix}لنگر کل واژگونی`, `${csvNumber(check.totalMomentDaNm, 0)} daN·m`],
      [`${prefix}درصد بهره‌برداری پایه`, `${csvNumber(check.utilizationPercent, 0)}٪`],
      [`${prefix}وضعیت پایه`, check.statusLabel],
      [`${prefix}بار محوری تقریبی پایه`, `${csvNumber(check.axialLoadDaN, 0)} daN`],
      [`${prefix}مبنای ظرفیت پایه`, check.pole.note],
    ];
  };
  const poleRows: string[][] = [];
  if (result.startPoleCheck) {
    poleRows.push(...poleRowsFor(result.startPoleCheck, result.startPoleCheck.sideLabel));
  }
  if (result.endPoleCheck) {
    poleRows.push(...poleRowsFor(result.endPoleCheck, result.endPoleCheck.sideLabel));
  }
  if (result.criticalPole) {
    poleRows.push([
      'پایه بحرانی',
      `${result.criticalPole.label} — ${result.criticalPole.poleCheck.pole.nameFa} (بهره‌برداری ${csvNumber(
        result.criticalPole.poleCheck.utilizationPercent,
        0
      )}٪)`,
    ]);
  }
  if (poleRows.length === 0) poleRows.push(['کنترل پایه', 'انجام نشد (پایه انتخاب نشده است)']);

  return buildCsvDocument(
    meta.title,
    [
      {
        heading: 'ورودی‌ها',
        columns: ['معیار', 'مقدار'],
        rows: [
          ['هادی', result.conductor.name],
          ['طول اسپن', `${csvNumber(result.spanM, 2)} m`],
          ['دمای هوا', `${csvNumber(result.temperatureC, 2)} °C`],
          ['سرعت باد', `${csvNumber(result.windSpeedMs, 2)} m/s`],
          ['کشش مبنا (EDS)', `${csvNumber(result.edsPercent, 2)}٪ بار گسیختگی در ۱۵ °C`],
          ['مبنای بار گسیختگی', result.conductor.utsBasis === 'messenger' ? 'سیم نگهدارنده' : result.conductor.utsBasis === 'bundle' ? 'کل باندل' : 'هادی'],
          ['منبع مشخصات', result.conductor.source],
          ['حداکثر اسپن مجاز', `${csvNumber(result.maxSpanM, 0)} m`],
          ['حداقل حریم از زمین', `${csvNumber(result.minClearanceM, 2)} m`],
        ],
      },
      {
        heading: 'نتیجه',
        columns: ['معیار', 'مقدار', 'واحد'],
        rows: [
          ['وضعیت کلی', result.overall.label, ''],
          ['کشش هادی', csvNumber(result.tensionDaN, 2), 'daN'],
          ['فلش', csvNumber(result.sagM, 4), 'm'],
          ['تنش هادی', csvNumber(result.stressDaNPerMm2, 4), 'daN/mm²'],
          ['تنش مجاز (۵۰٪ گسیختگی)', csvNumber(result.allowableStressDaNPerMm2, 4), 'daN/mm²'],
          ['وضعیت تنش', UTILIZATION_LABELS[stressLevel], ''],
          ['نسبت به بار گسیختگی', csvNumber(result.utsUsagePercent, 2), '%'],
          ['حداکثر فلش (۵۰ °C بدون باد)', csvNumber(result.maxSagM, 4), 'm'],
          ['فلش نسبت به اسپن', `${csvNumber(result.sagPercent, 2)}٪ (حد مجاز ${result.maxSagPercent}٪)`, ''],
          ['کشش در حداکثر فلش', csvNumber(result.maxSagTensionDaN, 2), 'daN'],
          ['فلش در حالت مبنا (۱۵ °C بدون باد)', csvNumber(result.baseSagM, 4), 'm'],
          ['کشش در حالت مبنا', csvNumber(result.baseTensionDaN, 2), 'daN'],
          ['فشار باد (q = 0.5·ρ·V²)', csvNumber(result.windSwing.pressureDaNPerM2, 2), 'daN/m²'],
          ['باد روی هر متر هادی', csvNumber(result.windSwing.windPerMetreDaN, 4), 'daN/m'],
          ['وزن هادی در هر متر', csvNumber(result.weightPerMetre, 4), 'daN/m'],
          ['زاویه نوسان باد', `${csvNumber(result.windSwing.swingAngleDeg, 1)}° (حد مجاز ${result.windSwing.angleLimitDeg}°)`, ''],
          ['جابه‌جایی جانبی وسط اسپن', `${csvNumber(result.windSwing.lateralSwingM, 2)} m (حد مجاز ${result.windSwing.displacementLimitM} m)`, ''],
          ['اسپن واردشده / حداکثر مجاز', `${csvNumber(result.spanM, 0)} / ${csvNumber(result.maxSpanM, 0)}`, 'm'],
        ],
      },
      {
        heading: 'کنترل پایه و حریم',
        columns: ['معیار', 'مقدار'],
        rows: [
          ...poleRows,
          [
            'فاصله از زمین',
            result.clearanceCheck
              ? `${csvNumber(result.clearanceCheck.clearanceM, 2)} m (حداقل ${csvNumber(result.clearanceCheck.minClearanceM, 2)} m)`
              : 'انجام نشد',
          ],
        ],
      },
      ...(result.warnings.length > 0
        ? [
            {
              heading: 'هشدارها',
              columns: ['مورد'],
              rows: result.warnings.map((warning) => [warning]),
            },
          ]
        : []),
      {
        heading: 'فلش در دماهای مختلف (بدون باد)',
        columns: ['دما (°C)', 'کشش (daN)', 'فلش (m)'],
        rows: result.sagTable.map((row) => [
          csvNumber(row.temperatureC, 0),
          csvNumber(row.tensionDaN, 2),
          csvNumber(row.sagM, 4),
        ]),
      },
      {
        heading: 'محدودیت‌ها',
        columns: ['مورد'],
        rows: SAG_TENSION_NOTES.map((note) => [note]),
      },
    ],
    meta.generatedAt
  );
}

export const SAG_TENSION_NOTES = [
  'فلش با رابطهٔ سهمی (W·L²/8T) محاسبه می‌شود؛ برای اسپن‌های بلند و اختلاف ارتفاع زیاد، روش کاتنری دقیق‌تر است.',
  'کشش مبنا (EDS) درصدی از بار گسیختگی هادی و در دمای ۱۵ درجه بدون باد تعریف شده است؛ مقدار آن باید با ضوابط خط و تجربهٔ بهره‌برداری تعیین شود.',
  'مشخصات هادی از فایل داده متمرکز (conductors.json) و مشخصات پایه از فایل داده متمرکز (poles.json) خوانده می‌شود و باید با کاتالوگ سازنده تطبیق داده شود.',
  'در کابل خودنگهدار (ABC) وزن و قطر کل باندل در فلش و باد و بار گسیختگی سیم نگهدارنده در کشش مبنا لحاظ می‌شود.',
  'فشار باد با q = 0.5·ρ·V² و ضریب پسا ۱٫۰ برای هادی و ۰٫۷ برای پایه بدنه محاسبه شده است؛ زاویه نوسان tan φ = w_wind / w و جابه‌جایی جانبی y = w_wind·L²/(8·T) است.',
  'بهره‌برداری پایه با ظرفیت خمشی مجاز (allowable_moment_daNm) مقایسه شده است؛ اثر مهار فقط با ضریب کاهشی روی لنگر کشش نامتعادل لحاظ شده و طراحی مستقل گای/مهار لازم است.',
  'ضریب تعداد هادی بارگذار باد صریح است: ۳ برای هادی لخت سه‌فاز و ۱ برای یک کابل/باندل مانند ۳×۷۰+۵۴٫۶. مثال باد ۲۰ m/s برای ۳×۷۰+۵۴٫۶: q = ۲۴٫۵ daN/m²، w_wind = ۰٫۸۸۲ daN/m و φ ≈ ۴۰٫۳°؛ L_eq=(L1+L2)/2 و لنگر پایه از همین q و ضریب محاسبه می‌شود. کنترل پایه برای ابتدا و انتهای اسپن جدا انجام و پایه بحرانی (بیشترین درصد بهره‌برداری) مشخص می‌شود؛ کنترل بار محوری فقط تقریبی است.',
  'حد مجاز اسپن و حریم از دیتابیس هادی/کابل خوانده می‌شود و قابل تنظیم است؛ مقادیر پیش‌فرض شهری/روستایی ۴۰ متر برای فشار ضعیف و ۷۰ متر برای فشار متوسط است.',
  'نتیجه مقدماتی است و جایگزین محاسبات کامل خط و تأیید مهندس طراح نیست.',
];
