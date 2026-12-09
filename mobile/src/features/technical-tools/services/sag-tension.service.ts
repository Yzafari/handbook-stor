/**
 * Sag and tension of one conductor span (the mechanical core of row 46–47 of
 * the standard sheet), exposed on its own so a linesman can size a span
 * without running the full pole check.
 *
 * The conductor table and the state equation are the same ones the pole check
 * uses (ported from the supplied simulator): parabolic sag, tension from the
 * conductor state equation at the entered temperature and wind, with the
 * initial state defined by an EDS percentage at 15 °C.
 */

import {
  CONDUCTORS,
  UTILIZATION_LABELS,
  classifyUtilization,
  type ConductorKey,
  type ConductorSpec,
} from './pole-mechanical.service.ts';
import { buildCsvDocument, csvNumber } from '../utils/csv.ts';

/** Temperatures of the sag table, °C. */
export const SAG_TABLE_TEMPERATURES = [0, 15, 25, 40, 50];

/** Base tension as a share of the ultimate strength, at 15 °C and no wind. */
export const DEFAULT_EDS_PERCENT = 20;

export const SAG_REFERENCE_TEMPERATURE_C = 15;

/** Drag coefficient 1.0 for a stranded conductor, 0.0625 = 1/16 (ρ·Cd/2). */
const WIND_PRESSURE_FACTOR = 0.0625;

export type SagTensionInput = {
  conductorKey: ConductorKey;
  /** Span between the two support points, m. */
  spanM: number;
  temperatureC: number;
  windSpeedMs: number;
  /** Base tension at 15 °C as a percentage of UTS; default 20. */
  edsPercent?: number;
};

export type SagTableRow = {
  temperatureC: number;
  tensionDaN: number;
  sagM: number;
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
};

function positive(value: number, name: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new RangeError(`${name} باید عددی بزرگ‌تر از صفر باشد.`);
  }
  return parsed;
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
  const weight = conductor.weight * 0.981;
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

export function calculateSagTension(input: SagTensionInput): SagTensionResult {
  const conductor = CONDUCTORS[input.conductorKey];
  if (!conductor) throw new Error('هادی انتخاب‌شده شناخته نشد.');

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

  const weight = conductor.weight * 0.981;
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
    allowableStressDaNPerMm2: (0.5 * conductor.uts) / conductor.area,
    sagM: sagOf(tension),
    maxSagM: sagOf(hotTension),
    maxSagTensionDaN: hotTension,
    baseSagM: sagOf(baseState.stress * conductor.area),
    utsUsagePercent: (tension / conductor.uts) * 100,
    sagTable: SAG_TABLE_TEMPERATURES.map((temperatureC) => {
      const row = stateAt({ conductor, spanM, temperatureC, windSpeedMs: 0, baseStress });
      const rowTension = row.stress * conductor.area;
      return { temperatureC, tensionDaN: rowTension, sagM: sagOf(rowTension) };
    }),
  };
}

/**
 * Excel copy of one sag/tension run: the inputs, the result, the sag table at
 * every listed temperature and the same limitations the screen shows.
 */
export function buildSagTensionCsv(
  result: SagTensionResult,
  meta: { title: string; generatedAt?: Date }
): string {
  const stressLevel = classifyUtilization(result.stressDaNPerMm2 / result.allowableStressDaNPerMm2);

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
        ],
      },
      {
        heading: 'نتیجه',
        columns: ['معیار', 'مقدار', 'واحد'],
        rows: [
          ['کشش هادی', csvNumber(result.tensionDaN, 2), 'daN'],
          ['فلش', csvNumber(result.sagM, 4), 'm'],
          ['تنش هادی', csvNumber(result.stressDaNPerMm2, 4), 'daN/mm²'],
          ['تنش مجاز (۵۰٪ گسیختگی)', csvNumber(result.allowableStressDaNPerMm2, 4), 'daN/mm²'],
          ['وضعیت تنش', UTILIZATION_LABELS[stressLevel], ''],
          ['نسبت به بار گسیختگی', csvNumber(result.utsUsagePercent, 2), '%'],
          ['حداکثر فلش (۵۰ °C بدون باد)', csvNumber(result.maxSagM, 4), 'm'],
          ['کشش در حداکثر فلش', csvNumber(result.maxSagTensionDaN, 2), 'daN'],
          ['فلش در حالت مبنا (۱۵ °C بدون باد)', csvNumber(result.baseSagM, 4), 'm'],
          ['کشش در حالت مبنا', csvNumber(result.baseTensionDaN, 2), 'daN'],
          ['فشار باد', csvNumber(result.windPressure, 2), 'daN/m²'],
          ['باد روی هر متر هادی', csvNumber(result.windPerMetre, 4), 'daN/m'],
          ['وزن هادی در هر متر', csvNumber(result.weightPerMetre, 4), 'daN/m'],
        ],
      },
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
  'مشخصات هادی از جدول همین برنامه است و باید با کاتالوگ سازنده تطبیق داده شود.',
  'باد فقط بار عرضی هادی را افزایش می‌دهد؛ اثر یخ، ارتعاش و مهاربندی در این محاسبه نیست.',
  'نتیجه مقدماتی است و جایگزین محاسبات کامل خط و تأیید مهندس طراح نیست.',
];
