import { buildCsvDocument, csvNumber } from '../utils/csv.ts';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS as CATALOG_CONDUCTOR_KEYS,
  getConductor,
  type ConductorSpec,
} from './conductorCatalog.ts';
import {
  POLES as CATALOG_POLES,
  POLE_LIST,
  getPole,
  type PoleSpec,
  searchPoles,
} from './poleCatalog.ts';

export type { ConductorSpec } from './conductorCatalog.ts';
export { CONDUCTORS } from './conductorCatalog.ts';
export type { PoleSpec } from './poleCatalog.ts';
export { POLES } from './poleCatalog.ts';
export { getPole, searchPoles, POLE_LIST } from './poleCatalog.ts';

export type NetworkLevel = 'LV' | 'MV';
export type PoleType = 'susp' | 'angle' | 'dead';
export type ConductorKey = string;
export type PoleKey = string;

export const POLES_MAP = CATALOG_POLES;

export const CONDUCTOR_KEYS: ConductorKey[] = CATALOG_CONDUCTOR_KEYS;

export const CONDUCTORS_BY_NETWORK: Record<NetworkLevel, ConductorSpec[]> = {
  LV: CATALOG_CONDUCTOR_KEYS.map((key) => CONDUCTORS[key]).filter((item) => item.network === 'LV'),
  MV: CATALOG_CONDUCTOR_KEYS.map((key) => CONDUCTORS[key]).filter((item) => item.network === 'MV'),
};

export const POLE_KEYS: PoleKey[] = POLE_LIST.map((p) => p.key);

export const NETWORK_DEFAULTS: Record<
  NetworkLevel,
  { conductorKey: ConductorKey; poleKey: PoleKey; span: number }
> = {
  LV: { conductorKey: 'abc_3x70_54_6', poleKey: 'concrete_9_300', span: 40 },
  MV: { conductorKey: 'acsr_dog', poleKey: 'concrete_12_400', span: 80 },
};

export const MIN_CLEARANCE: Record<NetworkLevel, number> = { LV: 5.5, MV: 6 };

export const POLE_TYPE_LABELS: Record<PoleType, string> = {
  susp: 'عبوری',
  angle: 'زاویه',
  dead: 'انتهایی / مهاری‌نشده',
};

export type UtilizationLevel = 0 | 1 | 2 | 3;

export const UTILIZATION_LABELS: Record<UtilizationLevel, string> = {
  0: 'ایده‌آل',
  1: 'آستانه',
  2: 'خطر',
  3: 'شکسته',
};

export function classifyUtilization(ratio: number): UtilizationLevel {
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
  if (!Number.isFinite(maxSpan) || maxSpan <= 0) return 2;
  if (span > maxSpan) return 2;
  if (span > 0.9 * maxSpan) return 1;
  return 0;
}

export type PoleMechanicalInput = {
  network: NetworkLevel;
  conductorKey: ConductorKey;
  poleKey: PoleKey;
  poleType: PoleType;
  span: number;
  windSpeed: number;
  temperature: number;
  lineAngle: number;
  /** Second adjacent span for suspension/angle poles, m. */
  secondSpan?: number;
  /** Guyed dead-end? */
  guyed?: boolean;
  guyTension?: number;
  guyAngle?: number;
  /** Design load factor applied to pole capacity check only. */
  loadFactor?: number;
  /** Pole capacity safety factor (allowable / sf). */
  poleSafetyFactor?: number;
  /** Wind pressure coefficient for conductor. */
  cdConductor?: number;
  /** Wind pressure coefficient for pole body. */
  cdPole?: number;
  /** Conductor max temperature used for clearance check, °C. */
  maxConductorTemp?: number;
  conductorOverride?: ConductorSpec;
  poleOverride?: PoleSpec;
};

export type PoleMechanicalResult = {
  conductor: ConductorSpec;
  pole: PoleSpec;
  tension: number;
  stress: number;
  allowableStress: number;
  stressRatio: number;
  sag: number;
  maxSag: number;
  windPressure: number;
  windPerMetre: number;
  windLoad: number;
  angleLoad: number;
  transverseLoad: number;
  longitudinalLoad: number;
  poleWindLoad: number;
  transverseMoment: number;
  longitudinalMoment: number;
  moment: number;
  equivalentTipLoad: number;
  utilization: number;
  designUtilization: number;
  freeHeight: number;
  loadHeight: number;
  clearance: number;
  minClearance: number;
  verticalLoad: number;
  baseTension: number;
  exposedLength: number;
  /** Resultant (wind-combined) sag, m. */
  sagResultant: number;
  /** Lateral displacement under wind, m. */
  lateralDisplacement: number;
  /** Swing angle under wind, degrees. */
  swingAngle: number;
  /** Max conductor temperature used for clearance, °C. */
  maxTemp: number;
  /** Overall multi-criteria status. */
  overallStatus: 'ok' | 'warn' | 'bad';
  overallReasons: string[];
  /** Guyed? */
  guyed: boolean;
};

const WIND_Q_CONST = 0.5 * 1.225 / 9.80665; // q = const * V^2

export function windPressure(V: number): number {
  return WIND_Q_CONST * V * V;
}

export function calculatePoleMechanics(input: PoleMechanicalInput): PoleMechanicalResult {
  const conductor = input.conductorOverride ?? getConductor(input.conductorKey);
  const pole = input.poleOverride ?? getPole(input.poleKey);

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
  const cdConductor = Number.isFinite(input.cdConductor) ? (input.cdConductor as number) : 1.0;
  const cdPole = Number.isFinite(input.cdPole) ? (input.cdPole as number) : 0.8;
  const loadFactor = Number.isFinite(input.loadFactor) ? (input.loadFactor as number) : 1.0;
  const poleSafetyFactor = Number.isFinite(input.poleSafetyFactor) ? (input.poleSafetyFactor as number) : 1.0;
  const maxTemp = Number.isFinite(input.maxConductorTemp) ? (input.maxConductorTemp as number) : 50;
  const guyed = !!input.guyed;
  const guyTension = Number.isFinite(input.guyTension) ? (input.guyTension as number) : 0;
  const guyAngle = Number.isFinite(input.guyAngle) ? (input.guyAngle as number) : 45;

  const baseStress = (0.2 * conductor.uts) / area;
  const unitWeight = weight / area;
  const stateConstant =
    (unitWeight * unitWeight * span * span * elasticModulus) / (24 * baseStress * baseStress);

  const stateAt = (temperature: number, windSpeed: number) => {
    const qp = windPressure(windSpeed);
    const windPerMetre = qp * cdConductor * (conductor.diameter / 1000);
    const combinedWeight = Math.hypot(weight, windPerMetre);
    const combined = combinedWeight / area;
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

    return { stress, windPressure: qp, windPerMetre };
  };

  const state = stateAt(input.temperature, input.windSpeed);
  const hotState = stateAt(maxTemp, 0);

  const tension = state.stress * area;
  const sag = (weight * span * span) / (8 * tension);
  const maxSag = (weight * span * span) / (8 * hotState.stress * area);

  const ww = state.windPerMetre;
  const wr = Math.hypot(weight, ww);
  const swingAngle = (Math.atan2(ww, weight) * 180) / Math.PI;
  const lateralDisplacement = (ww * span * span) / (8 * tension);
  const sagResultant = (wr * span * span) / (8 * tension);

  const h = pole.effectiveHeight;
  const loadHeight = h;
  const freeHeight = h;
  const topDiameter = pole.topDiameter;
  const baseDiameter = pole.bottomDiameter;
  const dAvg = (topDiameter + baseDiameter) / 2;

  const secondSpan = Number.isFinite(input.secondSpan) ? (input.secondSpan as number) : span;
  const exposedLength =
    input.poleType === 'dead' ? span / 2 : (span + secondSpan) / 2;

  const windLoad = state.windPerMetre * exposedLength;
  const angleRadians = input.poleType === 'angle' ? (input.lineAngle * Math.PI) / 180 : 0;
  const angleLoad = 2 * tension * Math.sin(angleRadians / 2);
  const windedConductors = conductor.windedConductors ?? conductor.circuits;
  const transverseLoad = windedConductors * (windLoad + angleLoad);

  let longitudinalLoad = 0;
  if (input.poleType === 'dead') {
    const raw = windedConductors * tension;
    if (guyed) {
      const guyComp = guyTension * Math.cos((guyAngle * Math.PI) / 180);
      longitudinalLoad = Math.max(0, raw - guyComp);
    } else {
      longitudinalLoad = raw;
    }
  }

  const poleWindLoad = state.windPressure * cdPole * dAvg * h;
  const poleBodyMoment = (state.windPressure * cdPole * dAvg * h * h) / 2;
  const transverseMomentClean = transverseLoad * h + poleBodyMoment;

  const longitudinalMoment = longitudinalLoad * h;
  const moment = Math.hypot(transverseMomentClean, longitudinalMoment);
  const equivalentTipLoad = moment / h;
  const allowableTop = pole.allowableTopLoad / Math.max(poleSafetyFactor, 1e-9);
  const allowableMoment = pole.allowableMoment / Math.max(poleSafetyFactor, 1e-9);
  const utilization = equivalentTipLoad / Math.max(pole.allowableTopLoad, 1e-9);
  const designUtilization = (equivalentTipLoad * loadFactor) / Math.max(allowableTop, 1e-9);

  const allowableStress = (0.5 * conductor.uts) / area;
  const stressRatio = state.stress / allowableStress;
  const minClearance = conductor.minClearanceM > 0 ? conductor.minClearanceM : MIN_CLEARANCE[input.network];
  const clearance = h - maxSag;

  const verticalLoad = windedConductors * weight * span;

  // overall multi-criteria status
  const reasons: string[] = [];
  if (conductor.maxSpanM > 0 && span > conductor.maxSpanM) {
    reasons.push(`اسپن ${span}m بیش از حد مجاز هادی (${conductor.maxSpanM}m)`);
  }
  if (clearance < minClearance) {
    reasons.push(`فاصله از زمین ${clearance.toFixed(2)}m کمتر از حداقل ${minClearance}m`);
  }
  if (utilization > 1 || designUtilization > 1) {
    reasons.push(`بار پایه ${(utilization * 100).toFixed(0)}٪ ظرفیت (بیش از ۱۰۰٪)`);
  }
  if (stressRatio > 1) {
    reasons.push(`تنش هادی ${(stressRatio * 100).toFixed(0)}٪ تنش مجاز`);
  }
  if (input.poleType === 'dead' && !guyed && longitudinalLoad > pole.allowableTopLoad) {
    reasons.push('پایه انتهایی بدون مهار: کشش طولی بیش از بار نوک مجاز (اسپن مجاز ناممکن)');
  }
  const overallStatus: 'ok' | 'warn' | 'bad' =
    reasons.length > 0 ? 'bad' : (utilization >= 0.7 || stressRatio >= 0.7 || clearance < minClearance + 0.5 ? 'warn' : 'ok');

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
    transverseMoment: transverseMomentClean,
    longitudinalMoment,
    moment,
    equivalentTipLoad,
    utilization,
    designUtilization,
    freeHeight,
    loadHeight,
    clearance,
    minClearance,
    verticalLoad,
    baseTension: baseStress * area,
    exposedLength,
    sagResultant,
    lateralDisplacement,
    swingAngle,
    maxTemp,
    overallStatus,
    overallReasons: reasons,
    guyed,
  };
}

export function findMaxSpan(input: PoleMechanicalInput): number {
  // Pre-check for dead-end un-guyed impossible case.
  if (input.poleType === 'dead' && !input.guyed) {
    try {
      const r = calculatePoleMechanics({ ...input, span: 1 });
      if (r.longitudinalLoad > (r.pole.allowableTopLoad || 1) || r.utilization > 1) {
        return 0;
      }
    } catch {
      // fall through
    }
  }

  const conductor = input.conductorOverride ?? getConductor(input.conductorKey);
  const maxConductor = conductor?.maxSpanM && conductor.maxSpanM > 0 ? conductor.maxSpanM : 300;

  let best = 0;
  for (let span = 1; span <= Math.min(300, maxConductor + 5); span += 1) {
    try {
      const result = calculatePoleMechanics({ ...input, span });
      if (
        result.utilization > 1 ||
        result.designUtilization > 1 ||
        result.stressRatio > 1 ||
        result.clearance < result.minClearance
      ) {
        best = span - 1;
        break;
      }
      best = span;
    } catch {
      best = span - 1;
      break;
    }
  }
  if (best < 0) best = 0;
  return Math.min(best, maxConductor);
}

export function findMaxSpanDetail(input: PoleMechanicalInput): { span: number; criterion: string } {
  const span = findMaxSpan(input);
  if (span <= 0) {
    if (input.poleType === 'dead' && !input.guyed) return { span: 0, criterion: 'pole' };
    return { span: 0, criterion: 'pole' };
  }
  // determine criterion by testing each constraint at span+1
  const conductor = input.conductorOverride ?? getConductor(input.conductorKey);
  const maxConductor = conductor?.maxSpanM && conductor.maxSpanM > 0 ? conductor.maxSpanM : 300;
  if (span >= maxConductor) return { span, criterion: 'conductor' };
  try {
    const r = calculatePoleMechanics({ ...input, span: span + 1 });
    if (r.clearance < r.minClearance) return { span, criterion: 'clearance' };
    if (r.stressRatio > 1) return { span, criterion: 'tension' };
    if (r.utilization > 1 || r.designUtilization > 1) return { span, criterion: 'pole' };
  } catch {
    // ignore
  }
  return { span, criterion: 'pole' };
}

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
          ['ضریب بار طراحی', csvNumber(input.loadFactor ?? 1.0, 2)],
          ['ضریب اطمینان ظرفیت پایه', csvNumber(input.poleSafetyFactor ?? 1.0, 2)],
        ],
      },
      {
        heading: 'ردیف‌های ۴۶ تا ۵۲',
        columns: ['ردیف', 'عنوان', 'مقدار', 'واحد', 'وضعیت'],
        rows: [
          ['۴۶', 'کشش هادی', csvNumber(result.tension, 2), 'daN', UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]],
          ['۴۷', 'فلش (Sag)', csvNumber(result.sag, 4), 'm', UTILIZATION_LABELS[classifyClearance(result.clearance, result.minClearance)]],
          ['۴۸', 'حداکثر فاصله پایه‌ها', maxSpanM >= 300 ? 'بیش از ۳۰۰' : csvNumber(maxSpanM, 0), 'm', UTILIZATION_LABELS[classifySpan(input.span, maxSpanM)]],
          ['۴۹', 'بار معادل نوک پایه', csvNumber(result.equivalentTipLoad, 2), 'daN', UTILIZATION_LABELS[classifyUtilization(result.utilization)]],
          ['۵۰', 'فشار باد', csvNumber(result.windPressure, 2), 'daN/m²', UTILIZATION_LABELS[classifyWind(input.windSpeed)]],
          ['۵۱', 'گشتاور خمشی', csvNumber(result.moment, 2), 'daN·m', UTILIZATION_LABELS[classifyUtilization(result.utilization)]],
          ['۵۲', 'تنش هادی', csvNumber(result.stress, 4), 'daN/mm²', UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]],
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
          ['فلش قائم (دمای ورودی)', csvNumber(result.sag, 4), 'm'],
          ['فلش قائم (حداکثر دما)', csvNumber(result.maxSag, 4), 'm'],
          ['فلش حاصل‌ضرب (باد)', csvNumber(result.sagResultant, 4), 'm'],
          ['جابه‌جایی جانبی', csvNumber(result.lateralDisplacement, 4), 'm'],
          ['زاویه نوسان', csvNumber(result.swingAngle, 2), '°'],
          ['ارتفاع هادی از زمین', csvNumber(result.clearance, 4), 'm'],
          ['حداقل ارتفاع مجاز', csvNumber(result.minClearance, 2), 'm'],
          ['ارتفاع آزاد پایه', csvNumber(result.freeHeight, 4), 'm'],
          ['ارتفاع اثر بار', csvNumber(result.loadHeight, 4), 'm'],
          ['ظرفیت پایه', csvNumber(result.pole.allowableTopLoad, 0), 'daN'],
          ['درصد استفاده از ظرفیت پایه', percent(result.utilization), '%'],
          ['درصد طراحی', percent(result.designUtilization), '%'],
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
          ['کشش مبنا ۲۰٪ بار گسیختگی در ۱۵ درجه، معادله حالت هادی و ضریب پسا قابل تنظیم برای هادی و پایه به کار رفته است.'],
          ['نتیجه مقدماتی است و تأیید مهندس طراح لازم دارد.'],
        ],
      },
    ],
    meta.generatedAt
  );
}