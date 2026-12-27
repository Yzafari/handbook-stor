/**
 * Mechanical check of distribution poles (rows 46–52 of the standard sheet):
 * conductor tension, sag, span limit, pole load, wind, cross loading and
 * conductor stress.
 *
 * Ported 1:1 from the supplied simulator. The conductor/pole tables are sample
 * values and must be matched against the manufacturer catalogue and the
 * utility standard before design use; results are preliminary.
 */

import { buildCsvDocument, csvNumber } from '../utils/csv.ts';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS as CATALOG_CONDUCTOR_KEYS,
  getConductor,
  type ConductorSpec,
} from './conductorCatalog.ts';

export type { ConductorSpec } from './conductorCatalog.ts';
export { CONDUCTORS } from './conductorCatalog.ts';

export type NetworkLevel = 'LV' | 'MV';
export type PoleType = 'susp' | 'angle' | 'dead';
export type ConductorKey = string;
export type PoleKey = 'p1' | 'p2' | 'p3' | 'p4' | 'p5';

export type PoleSpec = {
  key: PoleKey;
  name: string;
  /** Pole length, m. */
  length: number;
  /** Nominal tip strength, daN. */
  strength: number;
};

/** Catalogue keys that can be used for mechanical calculations. */
export const CONDUCTOR_KEYS: ConductorKey[] = CATALOG_CONDUCTOR_KEYS;

/** Catalogues for each network level (kept for screens that filter by network). */
export const CONDUCTORS_BY_NETWORK: Record<NetworkLevel, ConductorSpec[]> = {
  LV: CATALOG_CONDUCTOR_KEYS.map((key) => CONDUCTORS[key]).filter((item) => item.network === 'LV'),
  MV: CATALOG_CONDUCTOR_KEYS.map((key) => CONDUCTORS[key]).filter((item) => item.network === 'MV'),
};

export const POLES: Record<PoleKey, PoleSpec> = {
  p1: { key: 'p1', name: '۹ متر / ۳۰۰ daN', length: 9, strength: 300 },
  p2: { key: 'p2', name: '۹ متر / ۴۰۰ daN', length: 9, strength: 400 },
  p3: { key: 'p3', name: '۱۲ متر / ۴۰۰ daN', length: 12, strength: 400 },
  p4: { key: 'p4', name: '۱۲ متر / ۶۰۰ daN', length: 12, strength: 600 },
  p5: { key: 'p5', name: '۱۲ متر / ۸۰۰ daN', length: 12, strength: 800 },
};

export const POLE_KEYS: PoleKey[] = ['p1', 'p2', 'p3', 'p4', 'p5'];

export const NETWORK_DEFAULTS: Record<
  NetworkLevel,
  { conductorKey: ConductorKey; poleKey: PoleKey; span: number }
> = {
  LV: { conductorKey: 'abc_3x70_54_6', poleKey: 'p1', span: 40 },
  MV: { conductorKey: 'acsr_dog', poleKey: 'p3', span: 80 },
};

/** Minimum conductor height above ground, m. */
export const MIN_CLEARANCE: Record<NetworkLevel, number> = { LV: 5.5, MV: 6 };

export const POLE_TYPE_LABELS: Record<PoleType, string> = {
  susp: 'عبوری',
  angle: 'زاویه',
  dead: 'انتهایی / مهاری‌نشده',
};

/** 0 ideal, 1 threshold, 2 over capacity, 3 broken. */
export type UtilizationLevel = 0 | 1 | 2 | 3;

export const UTILIZATION_LABELS: Record<UtilizationLevel, string> = {
  0: 'ایده‌آل',
  1: 'آستانه',
  2: 'خطر',
  3: 'شکسته',
};

export function classifyUtilization(ratio: number): UtilizationLevel {
  // مقدار غیرعددی هرگز نباید «ایده‌آل» دیده شود.
  if (!Number.isFinite(ratio)) return 3;
  if (ratio >= 2) return 3;
  if (ratio > 1) return 2;
  if (ratio >= 0.7) return 1;
  return 0;
}

export function classifyWind(windSpeed: number): UtilizationLevel {
  if (!Number.isFinite(windSpeed)) return 2;
  if (windSpeed >= 35) return 2;
  if (windSpeed >= 25) return 1;
  return 0;
}

export function classifyClearance(clearance: number, minimum: number): UtilizationLevel {
  if (!Number.isFinite(clearance) || !Number.isFinite(minimum)) return 2;
  if (clearance < minimum) return 2;
  if (clearance < minimum + 0.5) return 1;
  return 0;
}

export function classifySpan(span: number, maxSpan: number): UtilizationLevel {
  if (span > maxSpan) return 2;
  if (span > 0.9 * maxSpan) return 1;
  return 0;
}

export type PoleMechanicalInput = {
  network: NetworkLevel;
  conductorKey: ConductorKey;
  poleKey: PoleKey;
  poleType: PoleType;
  /** Span length, m. */
  span: number;
  /** Wind speed, m/s. */
  windSpeed: number;
  /** Air temperature, °C. */
  temperature: number;
  /** Line deviation angle, degrees (used by angle poles). */
  lineAngle: number;
};

export type PoleMechanicalResult = {
  conductor: ConductorSpec;
  pole: PoleSpec;
  /** Horizontal conductor tension, daN. */
  tension: number;
  /** Conductor stress, daN/mm². */
  stress: number;
  /** Allowable stress (50% UTS), daN/mm². */
  allowableStress: number;
  stressRatio: number;
  /** Sag at the entered temperature/wind, m. */
  sag: number;
  /** Worst-case sag (50 °C, no wind), m. */
  maxSag: number;
  /** Wind pressure, daN/m². */
  windPressure: number;
  /** Wind force per metre of conductor, daN/m. */
  windPerMetre: number;
  /** Wind load per conductor, daN. */
  windLoad: number;
  /** Deviation (angle) load, daN. */
  angleLoad: number;
  /** Transverse load, daN. */
  transverseLoad: number;
  /** Longitudinal load, daN. */
  longitudinalLoad: number;
  /** Wind load on the pole body, daN. */
  poleWindLoad: number;
  /** Transverse moment, daN·m. */
  transverseMoment: number;
  /** Longitudinal moment, daN·m. */
  longitudinalMoment: number;
  /** Resultant moment, daN·m. */
  moment: number;
  /** Equivalent tip load, daN. */
  equivalentTipLoad: number;
  /** Tip load utilization (1 = nominal strength). */
  utilization: number;
  /** Free height of the pole, m. */
  freeHeight: number;
  /** Load application height, m. */
  loadHeight: number;
  /** Conductor height above ground, m. */
  clearance: number;
  /** Minimum allowed clearance, m. */
  minClearance: number;
  /** Vertical conductor load, daN. */
  verticalLoad: number;
  /** Base tension (EDS, 20% at 15 °C), daN. */
  baseTension: number;
  /** Wind-exposed length used for the transverse load, m. */
  exposedLength: number;
};

/**
 * States the conductor at a given temperature and wind speed, then derives all
 * row 46–52 quantities from the resulting tension.
 */
export function calculatePoleMechanics(input: PoleMechanicalInput & { conductorOverride?: ConductorSpec }): PoleMechanicalResult {
  const conductor = input.conductorOverride ?? getConductor(input.conductorKey);
  const pole = POLES[input.poleKey];

  if (!conductor) throw new Error('هادی انتخاب‌شده شناخته نشد.');
  if (!conductor.calculable) {
    throw new Error('این کابل/هادی برای محاسبه مکانیکی (فلش و کشش) مشخصات کافی ندارد.');
  }
  if (!pole) throw new Error('پایه انتخاب‌شده شناخته نشد.');
  if (!(input.span > 0)) throw new Error('طول اسپن باید بزرگ‌تر از صفر باشد.');
  if (!(input.windSpeed >= 0)) throw new Error('سرعت باد نمی‌تواند منفی باشد.');
  if (!Number.isFinite(input.span) || input.span > 1000) throw new Error('طول اسپن نامعتبر است (حداکثر ۱۰۰۰ متر).');
  if (!Number.isFinite(input.windSpeed) || input.windSpeed > 100) throw new Error('سرعت باد نامعتبر است (حداکثر ۱۰۰ متر بر ثانیه).');
  if (!Number.isFinite(input.temperature) || input.temperature < -60 || input.temperature > 120) {
    throw new Error('دما باید بین ۶۰- تا ۱۲۰ درجه سانتی‌گراد باشد.');
  }
  if (input.poleType === 'angle' && (!Number.isFinite(input.lineAngle) || input.lineAngle < 0 || input.lineAngle > 180)) {
    throw new Error('زاویه خط باید بین ۰ تا ۱۸۰ درجه باشد.');
  }

  const span = input.span;
  const weight = conductor.weight;
  const area = conductor.area;
  const elasticModulus = conductor.elasticModulus;

  const baseStress = (0.2 * conductor.uts) / area;
  const unitWeight = weight / area;
  const stateConstant =
    (unitWeight * unitWeight * span * span * elasticModulus) / (24 * baseStress * baseStress);

  const stateAt = (temperature: number, windSpeed: number) => {
    const windPressure = 0.0625 * windSpeed * windSpeed;
    const windPerMetre = (windPressure * conductor.diameter) / 1000;
    const combined = Math.hypot(weight, windPerMetre) / area;
    const equation = (stress: number) =>
      stress *
        stress *
        (stress +
          conductor.expansion * elasticModulus * (temperature - 15) +
          stateConstant -
          baseStress) -
      (combined * combined * span * span * elasticModulus) / 24;

    let low = 0.001;
    let high = 100;

    // ریشه باید داخل بازه باشد؛ قبلاً شکست جست‌وجو بی‌صدا لبه بازه (100) را جواب می‌داد.
    if (!(equation(low) < 0 && equation(high) > 0)) {
      throw new Error('محاسبه برای این شرایط همگرا نشد؛ ورودی‌ها را بررسی کنید.');
    }

    for (let i = 0; i < 60; i += 1) {
      const mid = (low + high) / 2;
      if (equation(mid) > 0) high = mid;
      else low = mid;
    }

    const stress = (low + high) / 2;
    if (!Number.isFinite(stress)) throw new Error('محاسبه تنش هادی به عدد معتبر نرسید.');

    return { stress, windPressure, windPerMetre };
  };

  const state = stateAt(input.temperature, input.windSpeed);
  const hotState = stateAt(50, 0);

  const tension = state.stress * area;
  const sag = (weight * span * span) / (8 * tension);
  const maxSag = (weight * span * span) / (8 * hotState.stress * area);

  // Embedded depth is 10% of the pole length plus 0.6 m; the load arm is
  // measured from 0.4 m above the ground line.
  const freeHeight = pole.length - (0.1 * pole.length + 0.6);
  const loadHeight = freeHeight - 0.4;
  const topDiameter = 0.17;
  const baseDiameter = topDiameter + 0.015 * pole.length;

  const exposedLength = input.poleType === 'dead' ? span / 2 : span;
  const windLoad = state.windPerMetre * exposedLength;
  const angleRadians = input.poleType === 'angle' ? (input.lineAngle * Math.PI) / 180 : 0;
  const angleLoad = 2 * tension * Math.sin(angleRadians / 2);
  const windedConductors = conductor.windedConductors ?? conductor.circuits;
  const transverseLoad = windedConductors * (windLoad + angleLoad);
  const longitudinalLoad = input.poleType === 'dead' ? windedConductors * tension : 0;

  const poleWindLoad =
    state.windPressure * 0.8 * ((topDiameter + baseDiameter) / 2) * freeHeight;
  const windArm = (freeHeight * (baseDiameter + 2 * topDiameter)) / (3 * (baseDiameter + topDiameter));
  const windMoment = poleWindLoad * windArm;

  const transverseMoment = transverseLoad * loadHeight + windMoment;
  const longitudinalMoment = longitudinalLoad * loadHeight;
  const moment = Math.hypot(transverseMoment, longitudinalMoment);
  const equivalentTipLoad = moment / (freeHeight - 0.25);
  const utilization = equivalentTipLoad / pole.strength;

  const allowableStress = (0.5 * conductor.uts) / area;
  const stressRatio = state.stress / allowableStress;
  const minClearance = MIN_CLEARANCE[input.network];
  const clearance = loadHeight - maxSag;

  return {
    conductor,
    pole,
    tension,
    stress: state.stress,
    allowableStress,
    stressRatio,
    sag,
    maxSag,
    windPressure: state.windPressure,
    windPerMetre: state.windPerMetre,
    windLoad,
    angleLoad,
    transverseLoad,
    longitudinalLoad,
    poleWindLoad,
    transverseMoment,
    longitudinalMoment,
    moment,
    equivalentTipLoad,
    utilization,
    freeHeight,
    loadHeight,
    clearance,
    minClearance,
    verticalLoad: windedConductors * weight * span,
    baseTension: baseStress * area,
    exposedLength,
  };
}

/**
 * Largest span that keeps the pole, conductor stress and clearance within
 * limits, scanning 10…300 m in 1 m steps. Returns 300 when nothing fails.
 */
export function findMaxSpan(input: PoleMechanicalInput & { conductorOverride?: ConductorSpec }): number {
  for (let span = 10; span <= 300; span += 1) {
    const result = calculatePoleMechanics({ ...input, span });

    if (
      result.utilization > 1 ||
      result.stressRatio > 1 ||
      result.clearance < result.minClearance
    ) {
      return span - 1;
    }
  }

  return 300;
}

/**
 * Excel export of one pole check: the inputs, the seven standard rows
 * (tension, sag, span limit, pole load, wind, cross loading, conductor
 * stress) and the load breakdown. Same numbers as the screen and the PDF.
 */
export function buildPoleMechanicalCsv(
  input: PoleMechanicalInput,
  result: PoleMechanicalResult,
  maxSpanM: number,
  meta: { title: string; generatedAt?: Date }
): string {
  const percent = (ratio: number) => csvNumber(ratio * 100, 2);

  return buildCsvDocument(
    meta.title,
    [
      {
        heading: 'ورودی‌ها',
        columns: ['معیار', 'مقدار'],
        rows: [
          ['نوع شبکه', input.network === 'LV' ? 'فشار ضعیف (۰٫۴ kV)' : 'فشار متوسط (۲۰ kV)'],
          ['هادی', result.conductor.name],
          ['پایه', result.pole.name],
          ['نوع پایه', POLE_TYPE_LABELS[input.poleType]],
          ['طول اسپن (m)', csvNumber(input.span, 2)],
          ['سرعت باد (m/s)', csvNumber(input.windSpeed, 2)],
          ['دمای هوا (°C)', csvNumber(input.temperature, 2)],
          ['زاویه انحراف خط (درجه)', csvNumber(input.lineAngle, 2)],
        ],
      },
      {
        heading: 'ردیف‌های ۴۶ تا ۵۲',
        columns: ['ردیف', 'عنوان', 'مقدار', 'واحد', 'وضعیت'],
        rows: [
          [
            '۴۶',
            'کشش هادی',
            csvNumber(result.tension, 2),
            'daN',
            UTILIZATION_LABELS[classifyUtilization(result.stressRatio)],
          ],
          [
            '۴۷',
            'فلش (Sag)',
            csvNumber(result.sag, 4),
            'm',
            UTILIZATION_LABELS[classifyClearance(result.clearance, result.minClearance)],
          ],
          [
            '۴۸',
            'حداکثر فاصله پایه‌ها',
            maxSpanM >= 300 ? 'بیش از ۳۰۰' : csvNumber(maxSpanM, 0),
            'm',
            UTILIZATION_LABELS[classifySpan(input.span, maxSpanM)],
          ],
          [
            '۴۹',
            'بار معادل نوک پایه',
            csvNumber(result.equivalentTipLoad, 2),
            'daN',
            UTILIZATION_LABELS[classifyUtilization(result.utilization)],
          ],
          [
            '۵۰',
            'فشار باد',
            csvNumber(result.windPressure, 2),
            'daN/m²',
            UTILIZATION_LABELS[classifyWind(input.windSpeed)],
          ],
          [
            '۵۱',
            'گشتاور خمشی',
            csvNumber(result.moment, 2),
            'daN·m',
            UTILIZATION_LABELS[classifyUtilization(result.utilization)],
          ],
          [
            '۵۲',
            'تنش هادی',
            csvNumber(result.stress, 4),
            'daN/mm²',
            UTILIZATION_LABELS[classifyUtilization(result.stressRatio)],
          ],
        ],
      },
      {
        heading: 'ریز محاسبه',
        columns: ['معیار', 'مقدار', 'واحد'],
        rows: [
          ['کشش مبنا (EDS، ۲۰٪ در ۱۵°C)', csvNumber(result.baseTension, 2), 'daN'],
          ['کشش / بار گسیختگی', percent(result.tension / result.conductor.uts), '%'],
          ['تنش مجاز (۵۰٪ UTS)', csvNumber(result.allowableStress, 4), 'daN/mm²'],
          ['نسبت تنش', percent(result.stressRatio), '%'],
          ['فلش حداکثر (۵۰°C بدون باد)', csvNumber(result.maxSag, 4), 'm'],
          ['ارتفاع هادی از زمین', csvNumber(result.clearance, 4), 'm'],
          ['حداقل ارتفاع مجاز', csvNumber(result.minClearance, 2), 'm'],
          ['ارتفاع آزاد پایه', csvNumber(result.freeHeight, 4), 'm'],
          ['ارتفاع اثر بار', csvNumber(result.loadHeight, 4), 'm'],
          ['ظرفیت پایه', csvNumber(result.pole.strength, 0), 'daN'],
          ['درصد استفاده از ظرفیت پایه', percent(result.utilization), '%'],
          ['بار قائم هادی‌ها', csvNumber(result.verticalLoad, 2), 'daN'],
          ['بار عرضی کل', csvNumber(result.transverseLoad, 2), 'daN'],
          ['بار طولی کل', csvNumber(result.longitudinalLoad, 2), 'daN'],
          ['باد روی هر متر هادی', csvNumber(result.windPerMetre, 4), 'daN/m'],
          ['باد روی هر هادی', csvNumber(result.windLoad, 2), 'daN'],
          ['باد روی بدنه پایه', csvNumber(result.poleWindLoad, 2), 'daN'],
        ],
      },
      {
        heading: 'محدودیت‌ها',
        columns: ['مورد'],
        rows: [
          ['مشخصات هادی از فایل داده متمرکز conductors.json خوانده شده و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شود.'],
          ['در کابل خودنگهدار (ABC) وزن و قطر کل باندل و بار گسیختگی مبنای سیم نگهدارنده به کار رفته است.'],
          ['کشش مبنا ۲۰٪ بار گسیختگی در ۱۵ درجه، معادله حالت هادی و ضریب پسا ۱٫۰ برای هادی و ۰٫۸ برای پایه به کار رفته است.'],
          ['نتیجه مقدماتی است و تأیید مهندس طراح لازم دارد.'],
        ],
      },
    ],
    meta.generatedAt
  );
}