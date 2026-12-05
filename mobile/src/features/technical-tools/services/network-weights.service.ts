/**
 * Weight/volume calculations for distribution network accessories.
 *
 * Port of the reference module shipped as vazntxt.txt (version 1.0.0), which
 * was extracted from "وزن_و_حجم_متعلقات_شبکه_توزیع.xlsx". Formulas, constants
 * and rounding match the source; the only change is that the flat-bar and
 * round-bar kg/m values are evaluated from the spreadsheet formula instead of
 * being parsed from an Excel formula string.
 */

/**
 * Weight and volume data for distribution network accessories.
 *
 * Source: "وزن_و_حجم_متعلقات_شبکه_توزیع.xlsx" (extracted as
 * vazntxt.txt, version 1.0.0). Data only — no UI imports, so it can be unit
 * tested. Units are documented on every field.
 *
 * The spreadsheet stores the kg/m of flat bars and round bars as Excel
 * formulas referencing the steel density cell (7.85 g/cm³); those values are
 * evaluated here with the same formula so the catalogue holds real numbers.
 */

import type { ReportPayload } from '../utils/reportHtml';
import { buildCsvDocument, csvNumber } from '../utils/csv.ts';

export const STEEL_DENSITY_G_PER_CM3 = 7.85;

/** Hot-dip galvanizing mass per square metre, by steel thickness. */
export const GALVANIZING_G_PER_M2 = {
  over6mm: 610,
  from3To6mm: 505,
  from1_5To3mm: 395,
  fastener: 350,
} as const;

export type InsulatorRecord = {
  id: number;
  group: string;
  model: string;
  ratedKV: number | null;
  diameter: number | null;
  height: number | null;
  dimensionUnit: 'in' | 'mm';
  weight: number | null;
  weightUnit: 'kg' | 'lb';
};

export const INSULATORS: InsulatorRecord[] = [
  { id: 1, group: 'مقره سوزنی چینی', model: 'ANSI 55-2', ratedKV: 7.2, diameter: 3.75, height: 3.25, dimensionUnit: 'in', weight: 0.7, weightUnit: 'kg' },
  { id: 2, group: 'مقره سوزنی چینی', model: 'ANSI 55-3', ratedKV: 11.5, diameter: 4.75, height: 3.75, dimensionUnit: 'in', weight: 1.03, weightUnit: 'kg' },
  { id: 3, group: 'مقره سوزنی چینی', model: 'ANSI 55-4', ratedKV: 13.2, diameter: 5.5, height: 4.375, dimensionUnit: 'in', weight: 1.79, weightUnit: 'kg' },
  { id: 4, group: 'مقره سوزنی چینی', model: 'ANSI 55-5', ratedKV: 14.2, diameter: 7, height: 4.875, dimensionUnit: 'in', weight: 2.9, weightUnit: 'kg' },
  { id: 5, group: 'مقره سوزنی چینی', model: 'ANSI 55-6', ratedKV: 23, diameter: 8.375, height: 5.5, dimensionUnit: 'in', weight: 5, weightUnit: 'kg' },
  { id: 6, group: 'مقره سوزنی چینی', model: 'ANSI 56-1', ratedKV: 23, diameter: 7.5, height: 5.75, dimensionUnit: 'in', weight: 3.6, weightUnit: 'kg' },
  { id: 7, group: 'مقره سوزنی چینی', model: 'ANSI 56-2', ratedKV: 23, diameter: 9, height: 6.5, dimensionUnit: 'in', weight: 5.5, weightUnit: 'kg' },
  { id: 8, group: 'مقره سوزنی چینی', model: 'ANSI 56-3', ratedKV: 34.5, diameter: 10.5, height: 7.5, dimensionUnit: 'in', weight: 7.5, weightUnit: 'kg' },
  { id: 9, group: 'مقره سوزنی چینی', model: 'Ensto SDI30 (IEC)', ratedKV: 24, diameter: 170, height: 160, dimensionUnit: 'mm', weight: 3.37, weightUnit: 'kg' },
  { id: 10, group: 'مقره سوزنی چینی', model: 'Ensto SDI37 (IEC)', ratedKV: 24, diameter: 170, height: 212, dimensionUnit: 'mm', weight: 3.61, weightUnit: 'kg' },
  { id: 11, group: 'مقره سوزنی چینی', model: 'Ensto SDI38 (IEC)', ratedKV: 24, diameter: 200, height: 208, dimensionUnit: 'mm', weight: 4.9, weightUnit: 'kg' },
  { id: 12, group: 'مقره سوزنی چینی', model: 'Ensto SDI31 (IEC)', ratedKV: 24, diameter: null, height: null, dimensionUnit: 'mm', weight: 4.595, weightUnit: 'kg' },
  { id: 13, group: 'مقره پایه‌دار (Line Post)', model: 'ANSI 57-1', ratedKV: 23, diameter: 5.5, height: 9.75, dimensionUnit: 'in', weight: 5, weightUnit: 'kg' },
  { id: 14, group: 'مقره پایه‌دار (Line Post)', model: 'ANSI 57-2', ratedKV: 34.5, diameter: 6, height: 12.75, dimensionUnit: 'in', weight: 8, weightUnit: 'kg' },
  { id: 15, group: 'مقره پایه‌دار (Line Post)', model: 'ANSI 57-3', ratedKV: 46, diameter: 6.5, height: 15.75, dimensionUnit: 'in', weight: 11, weightUnit: 'kg' },
  { id: 16, group: 'مقره پایه‌دار کامپوزیت', model: 'Ensto SDI82.2M206', ratedKV: 24, diameter: 4.72, height: 11.61, dimensionUnit: 'in', weight: 5.84, weightUnit: 'lb' },
  { id: 17, group: 'مقره بشقابی چینی (IEC)', model: 'U70BS', ratedKV: null, diameter: 255, height: 127, dimensionUnit: 'mm', weight: 4.7, weightUnit: 'kg' },
  { id: 18, group: 'مقره بشقابی چینی (IEC)', model: 'U70BL', ratedKV: null, diameter: 255, height: 146, dimensionUnit: 'mm', weight: 4.8, weightUnit: 'kg' },
  { id: 19, group: 'مقره بشقابی چینی (IEC)', model: 'U100L', ratedKV: null, diameter: 255, height: 146, dimensionUnit: 'mm', weight: 5.7, weightUnit: 'kg' },
  { id: 20, group: 'مقره بشقابی چینی (IEC)', model: 'U120B', ratedKV: null, diameter: 255, height: 146, dimensionUnit: 'mm', weight: 5.8, weightUnit: 'kg' },
  { id: 21, group: 'مقره بشقابی چینی (IEC)', model: 'U160C', ratedKV: null, diameter: 280, height: 170, dimensionUnit: 'mm', weight: 8.7, weightUnit: 'kg' },
  { id: 22, group: 'مقره بشقابی چینی (IEC)', model: 'U210C', ratedKV: null, diameter: 300, height: 178, dimensionUnit: 'mm', weight: 11.1, weightUnit: 'kg' },
  { id: 23, group: 'مقره بشقابی شیشه‌ای (IEC)', model: 'U70B/146', ratedKV: null, diameter: 255, height: 146, dimensionUnit: 'mm', weight: 3.6, weightUnit: 'kg' },
  { id: 24, group: 'مقره بشقابی شیشه‌ای (IEC)', model: 'U120B/146', ratedKV: null, diameter: 255, height: 146, dimensionUnit: 'mm', weight: 3.9, weightUnit: 'kg' },
  { id: 25, group: 'مقره بشقابی ANSI', model: 'ANSI 52-1', ratedKV: 7.5, diameter: 6.5, height: 5.5, dimensionUnit: 'in', weight: 2.5, weightUnit: 'kg' },
  { id: 26, group: 'مقره بشقابی ANSI', model: 'ANSI 52-3 (نوع 8 in)', ratedKV: 10, diameter: 8, height: 5.75, dimensionUnit: 'in', weight: 4, weightUnit: 'kg' },
  { id: 27, group: 'مقره بشقابی ANSI', model: 'ANSI 52-3 15k', ratedKV: 10, diameter: 10.75, height: 5.75, dimensionUnit: 'in', weight: 4.5, weightUnit: 'kg' },
  { id: 28, group: 'مقره بشقابی ANSI', model: 'ANSI 52-4', ratedKV: 10, diameter: 10.75, height: 5.75, dimensionUnit: 'in', weight: 4.5, weightUnit: 'kg' },
  { id: 29, group: 'مقره بشقابی ANSI', model: 'ANSI 52-5', ratedKV: 10, diameter: 10.75, height: 5.75, dimensionUnit: 'in', weight: 6, weightUnit: 'kg' },
  { id: 30, group: 'مقره بشقابی ANSI', model: 'ANSI 52-9A', ratedKV: 7.5, diameter: 4.5, height: 6.25, dimensionUnit: 'in', weight: 2.33, weightUnit: 'kg' },
  { id: 31, group: 'مقره قرقره‌ای (فشار ضعیف)', model: 'ANSI 53-1', ratedKV: null, diameter: 2.25, height: 2.125, dimensionUnit: 'in', weight: 0.5, weightUnit: 'lb' },
  { id: 32, group: 'مقره قرقره‌ای (فشار ضعیف)', model: 'ANSI 53-2', ratedKV: null, diameter: 3, height: 3, dimensionUnit: 'in', weight: 1.19, weightUnit: 'lb' },
  { id: 33, group: 'مقره قرقره‌ای (فشار ضعیف)', model: 'ANSI 53-3', ratedKV: null, diameter: 3, height: 3.1875, dimensionUnit: 'in', weight: 1.3, weightUnit: 'lb' },
  { id: 34, group: 'مقره قرقره‌ای (فشار ضعیف)', model: 'ANSI 53-4', ratedKV: null, diameter: 4.125, height: 3, dimensionUnit: 'in', weight: 2.35, weightUnit: 'lb' },
];

export type AngleRecord = {
  section: string;
  /** Leg width, mm. */
  b: number;
  /** Thickness, mm. */
  t: number;
  /** Root radius, mm. */
  r1: number;
};

export const ANGLES: AngleRecord[] = [
  { section: 'L 30×30×3', b: 30, t: 3, r1: 5 },
  { section: 'L 40×40×4', b: 40, t: 4, r1: 6 },
  { section: 'L 45×45×5', b: 45, t: 5, r1: 7 },
  { section: 'L 50×50×5', b: 50, t: 5, r1: 7 },
  { section: 'L 60×60×6', b: 60, t: 6, r1: 8 },
  { section: 'L 65×65×7', b: 65, t: 7, r1: 9 },
  { section: 'L 70×70×7', b: 70, t: 7, r1: 9 },
  { section: 'L 75×75×7', b: 75, t: 7, r1: 9 },
  { section: 'L 80×80×8', b: 80, t: 8, r1: 10 },
  { section: 'L 90×90×9', b: 90, t: 9, r1: 11 },
  { section: 'L 100×100×10', b: 100, t: 10, r1: 12 },
  { section: 'L 120×120×12', b: 120, t: 12, r1: 13 },
];

export type SteelSectionKind = 'channel' | 'flat' | 'roundBar';

export type SteelSectionRecord = {
  section: string;
  description: string;
  /** Plain steel mass per metre, kg/m. */
  kgPerM: number;
  kind: SteelSectionKind;
};

const flatKgPerM = (widthMm: number, thicknessMm: number) =>
  (widthMm * thicknessMm * STEEL_DENSITY_G_PER_CM3) / 1000;

const roundBarKgPerM = (diameterMm: number) =>
  ((Math.PI / 4) * diameterMm * diameterMm * STEEL_DENSITY_G_PER_CM3) / 1000;

export const STEEL_SECTIONS: SteelSectionRecord[] = [
  { section: 'ناودانی UPN 80', description: 'h=80 mm', kgPerM: 8.64, kind: 'channel' },
  { section: 'ناودانی UPN 100', description: 'h=100 mm', kgPerM: 10.6, kind: 'channel' },
  { section: 'ناودانی UPN 120', description: 'h=120 mm', kgPerM: 13.4, kind: 'channel' },
  { section: 'ناودانی UPN 140', description: 'h=140 mm', kgPerM: 16, kind: 'channel' },
  { section: 'ناودانی UPN 160', description: 'h=160 mm', kgPerM: 18.8, kind: 'channel' },
  { section: 'ناودانی UPN 180', description: 'h=180 mm', kgPerM: 22, kind: 'channel' },
  { section: 'ناودانی UPN 200', description: 'h=200 mm', kgPerM: 25.3, kind: 'channel' },
  { section: 'تسمه 30×3', description: '30×3 mm', kgPerM: flatKgPerM(30, 3), kind: 'flat' },
  { section: 'تسمه 40×4', description: '40×4 mm', kgPerM: flatKgPerM(40, 4), kind: 'flat' },
  { section: 'تسمه 40×5', description: '40×5 mm', kgPerM: flatKgPerM(40, 5), kind: 'flat' },
  { section: 'تسمه 50×5', description: '50×5 mm', kgPerM: flatKgPerM(50, 5), kind: 'flat' },
  { section: 'تسمه 50×6', description: '50×6 mm', kgPerM: flatKgPerM(50, 6), kind: 'flat' },
  { section: 'تسمه 60×6', description: '60×6 mm', kgPerM: flatKgPerM(60, 6), kind: 'flat' },
  { section: 'تسمه 80×8', description: '80×8 mm', kgPerM: flatKgPerM(80, 8), kind: 'flat' },
  { section: 'میلگرد گرد Ø10', description: 'Ø10 mm', kgPerM: roundBarKgPerM(10), kind: 'roundBar' },
  { section: 'میلگرد گرد Ø12', description: 'Ø12 mm', kgPerM: roundBarKgPerM(12), kind: 'roundBar' },
  { section: 'میلگرد گرد Ø16', description: 'Ø16 mm', kgPerM: roundBarKgPerM(16), kind: 'roundBar' },
];

/** DIN fastener dimensions, millimetres. */
export const FASTENER_DIMENSIONS: Record<
  string,
  {
    d: number;
    boltAcrossFlats: number;
    headHeight: number;
    nutAcrossFlats: number;
    nutHeight: number;
    washerID: number;
    washerOD: number;
    washerT: number;
  }
> = {
  M8: { d: 8, boltAcrossFlats: 13, headHeight: 5.3, nutAcrossFlats: 13, nutHeight: 6.5, washerID: 8.4, washerOD: 16, washerT: 1.6 },
  M10: { d: 10, boltAcrossFlats: 17, headHeight: 6.4, nutAcrossFlats: 17, nutHeight: 8, washerID: 10.5, washerOD: 20, washerT: 2 },
  M12: { d: 12, boltAcrossFlats: 19, headHeight: 7.5, nutAcrossFlats: 19, nutHeight: 10, washerID: 13, washerOD: 24, washerT: 2.5 },
  M16: { d: 16, boltAcrossFlats: 24, headHeight: 10, nutAcrossFlats: 24, nutHeight: 13, washerID: 17, washerOD: 30, washerT: 3 },
  M20: { d: 20, boltAcrossFlats: 30, headHeight: 12.5, nutAcrossFlats: 30, nutHeight: 16, washerID: 21, washerOD: 37, washerT: 3 },
  M24: { d: 24, boltAcrossFlats: 36, headHeight: 15, nutAcrossFlats: 36, nutHeight: 19, washerID: 25, washerOD: 44, washerT: 4 },
};

export type FastenerSize = 'M12' | 'M16' | 'M20' | 'M24';

export type FastenerRecord = {
  type: 'پیچ شش‌گوش یک‌سر رزوه' | 'پیچ دوسر رزوه (بدون مهره)' | 'مهره شش‌گوش (DIN 934)' | 'واشر تخت گرد (DIN 125)';
  size: FastenerSize;
  lengthMm: number | null;
};

const bolt = (size: FastenerSize, lengthMm: number): FastenerRecord => ({ type: 'پیچ شش‌گوش یک‌سر رزوه', size, lengthMm });
const stud = (size: FastenerSize, lengthMm: number): FastenerRecord => ({ type: 'پیچ دوسر رزوه (بدون مهره)', size, lengthMm });
const nut = (size: FastenerSize): FastenerRecord => ({ type: 'مهره شش‌گوش (DIN 934)', size, lengthMm: null });
const washer = (size: FastenerSize): FastenerRecord => ({ type: 'واشر تخت گرد (DIN 125)', size, lengthMm: null });

export const FASTENERS: FastenerRecord[] = [
  bolt('M12', 40), bolt('M12', 50), bolt('M12', 60), bolt('M12', 70), bolt('M12', 100),
  bolt('M16', 40), bolt('M16', 50), bolt('M16', 60), bolt('M16', 70), bolt('M16', 80),
  bolt('M16', 100), bolt('M16', 120), bolt('M16', 150), bolt('M16', 200),
  bolt('M20', 60), bolt('M20', 80), bolt('M20', 100), bolt('M20', 150), bolt('M20', 200), bolt('M20', 250),
  bolt('M24', 100), bolt('M24', 150),
  stud('M16', 250), stud('M16', 300), stud('M16', 350), stud('M16', 400), stud('M16', 450), stud('M16', 500),
  stud('M20', 300), stud('M20', 400), stud('M20', 500), stud('M20', 600),
  nut('M12'), nut('M16'), nut('M20'), nut('M24'),
  washer('M12'), washer('M16'), washer('M20'), washer('M24'),
];

/** Limits and caveats copied from the source spreadsheet. */
export const WEIGHT_NOTES = [
  'وزن مقره‌ها از مقادیر درج‌شده در فایل منبع است و بین سازندگان تفاوت دارد.',
  'حجم مقره، حجم محیطی استوانه‌ای است و حجم واقعی ماده مقره نیست.',
  'وزن پیچ و مهره برآورد هندسی است؛ فایل منبع اختلاف تقریبی حدود ±۵ درصد با جداول رایج را ذکر می‌کند.',
  'ابعاد نمونه کنسول و واشر چهارگوش، مقادیر قطعی استاندارد تلقی نشوند.',
  'جرم پوشش گالوانیزه بر اساس پارامترهای فایل منبع محاسبه می‌شود.',
  'چگالی فولاد ۷٫۸۵ گرم بر سانتی‌متر مکعب و ضخامت پوشش گالوانیزه بر پایه جدول فایل منبع است.',
];

const PI = Math.PI;
const DENSITY = STEEL_DENSITY_G_PER_CM3;

export type FastenerKind = 'bolt' | 'stud' | 'nut' | 'washer';

export type InsulatorResult = {
  group: string;
  model: string;
  quantity: number;
  unitMassKg: number;
  massKg: number;
  diameterCm: number | null;
  heightCm: number | null;
  volumeCm3: number | null;
  volumeMeaning: string;
};

export type AngleResult = {
  section: string;
  lengthM: number;
  quantity: number;
  areaMm2: number;
  volumeCm3: number;
  plainMassKg: number;
  galvanizedMassKg: number;
  massKg: number;
  unitMassKgPerM: number;
};

export type SteelMemberResult = {
  section: string;
  kind: SteelSectionRecord['kind'];
  lengthM: number;
  quantity: number;
  plainMassKg: number;
  galvanizedMassKg: number;
  massKg: number;
  volumeCm3: number;
  unitMassKgPerM: number;
};

export type SquareWasherResult = {
  quantity: number;
  volumeCm3: number;
  plainMassKg: number;
  galvanizedMassKg: number;
  massKg: number;
  surfaceM2: number;
};

export type FastenerResult = {
  type: FastenerKind;
  size: string;
  lengthMm: number | null;
  quantity: number;
  volumeCm3: number;
  surfaceM2: number;
  plainMassKg: number;
  galvanizedMassKg: number;
  massKg: number;
};

function positive(value: number | string | null | undefined, name: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new RangeError(`${name} باید عددی بزرگ‌تر از صفر باشد.`);
  }
  return parsed;
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Coating mass per square metre for a steel thickness in millimetres. */
export function coatingRate(thicknessMm: number): number {
  const thickness = positive(thicknessMm, 'ضخامت');
  if (thickness >= 6) return GALVANIZING_G_PER_M2.over6mm;
  if (thickness >= 3) return GALVANIZING_G_PER_M2.from3To6mm;
  return GALVANIZING_G_PER_M2.from1_5To3mm;
}

export function insulatorGroups(): string[] {
  const groups: string[] = [];
  for (const item of INSULATORS) {
    if (!groups.includes(item.group)) groups.push(item.group);
  }
  return groups;
}

export function listInsulators(filters: { group?: string; query?: string } = {}): InsulatorRecord[] {
  return INSULATORS.filter(
    (item) =>
      (!filters.group || item.group === filters.group) &&
      (!filters.query || `${item.model} ${item.group}`.toLowerCase().includes(filters.query.toLowerCase()))
  );
}

/** Mass and envelope volume of an insulator (volume is a cylinder, not material). */
export function calculateInsulator({
  model,
  quantity = 1,
  diameter,
  height,
  dimensionUnit,
  weight,
  weightUnit,
}: {
  model: string;
  quantity?: number;
  diameter?: number | null;
  height?: number | null;
  dimensionUnit?: 'in' | 'mm';
  weight?: number | null;
  weightUnit?: 'kg' | 'lb';
}): InsulatorResult {
  const item = INSULATORS.find((candidate) => candidate.model === model);
  if (!item) throw new Error(`مدل مقره «${model}» در بانک اطلاعاتی موجود نیست.`);

  const qty = positive(quantity, 'تعداد');
  const d = diameter ?? item.diameter;
  const h = height ?? item.height;
  const unit = dimensionUnit ?? item.dimensionUnit;
  const rawWeight = weight ?? item.weight;
  const massUnit = weightUnit ?? item.weightUnit;

  let diameterCm: number | null = null;
  let heightCm: number | null = null;
  let volumeCm3: number | null = null;

  if (d != null && h != null) {
    diameterCm = unit === 'in' ? positive(d, 'قطر') * 2.54 : positive(d, 'قطر') / 10;
    heightCm = unit === 'in' ? positive(h, 'ارتفاع') * 2.54 : positive(h, 'ارتفاع') / 10;
    volumeCm3 = ((PI / 4) * diameterCm ** 2 * heightCm) * qty;
  }

  if (rawWeight == null) {
    throw new Error('وزن این مدل در فایل منبع ثبت نشده است؛ وزن را دستی وارد کنید.');
  }

  const unitMassKg = massUnit === 'lb' ? positive(rawWeight, 'وزن') * 0.45359237 : positive(rawWeight, 'وزن');

  return {
    group: item.group,
    model: item.model,
    quantity: qty,
    unitMassKg: round(unitMassKg),
    massKg: round(unitMassKg * qty),
    diameterCm: diameterCm == null ? null : round(diameterCm),
    heightCm: heightCm == null ? null : round(heightCm),
    volumeCm3: volumeCm3 == null ? null : round(volumeCm3),
    volumeMeaning: 'حجم محیطی استوانه‌ای، نه حجم واقعی ماده',
  };
}

/** Angle steel: length in metres, quantity in pieces. */
export function calculateAngle({
  section,
  lengthM,
  quantity = 1,
  galvanize = true,
}: {
  section: string;
  lengthM: number;
  quantity?: number;
  galvanize?: boolean;
}): AngleResult {
  const angle = ANGLES.find((candidate) => candidate.section === section);
  if (!angle) throw new Error(`مقطع نبشی «${section}» در بانک اطلاعاتی موجود نیست.`);

  const length = positive(lengthM, 'طول');
  const qty = positive(quantity, 'تعداد');
  const areaMm2 = angle.t * (2 * angle.b - angle.t) + 0.1073 * angle.r1 ** 2;
  const plainKgPerM = (areaMm2 * DENSITY) / 1000;
  const coatingKgPerM = ((4 * angle.b) / 1000) * (coatingRate(angle.t) / 1000);
  const unitMassKg = plainKgPerM + (galvanize ? coatingKgPerM : 0);

  return {
    section,
    lengthM: length,
    quantity: qty,
    areaMm2: round(areaMm2),
    volumeCm3: round(areaMm2 * length * qty),
    plainMassKg: round(plainKgPerM * length * qty),
    galvanizedMassKg: round(unitMassKg * length * qty),
    massKg: round(unitMassKg * length * qty),
    unitMassKgPerM: round(unitMassKg),
  };
}

/** Channel, flat bar or round bar, based on the unit mass recorded in the catalogue. */
export function calculateSteelMember({
  section,
  lengthM,
  quantity = 1,
  galvanize = true,
}: {
  section: string;
  lengthM: number;
  quantity?: number;
  galvanize?: boolean;
}): SteelMemberResult {
  const item = STEEL_SECTIONS.find((candidate) => candidate.section === section);
  if (!item) throw new Error(`مقطع فولادی «${section}» در بانک اطلاعاتی موجود نیست.`);

  const length = positive(lengthM, 'طول');
  const qty = positive(quantity, 'تعداد');
  const plainKgPerM = Number(item.kgPerM);
  let coatingPerM = 0;

  if (galvanize) {
    if (item.kind === 'channel') {
      const height = Number(item.description.match(/h=(\d+)/)?.[1]);
      const widths: Record<number, number> = { 80: 45, 100: 50, 120: 55, 140: 60, 160: 65, 180: 70, 200: 75 };
      const width = widths[height];
      if (!height || !width) throw new Error('ابعاد سطح گالوانیزه این ناودانی در داده منبع موجود نیست.');
      coatingPerM = (((2 * height + 4 * width) / 1000) * GALVANIZING_G_PER_M2.over6mm) / 1000;
    } else {
      const match = item.description.match(/(\d+(?:\.\d+)?)×(\d+(?:\.\d+)?)/);
      if (item.kind === 'flat' && match) {
        const width = Number(match[1]);
        const thickness = Number(match[2]);
        coatingPerM = ((2 * (width + thickness)) / 1000) * (coatingRate(thickness) / 1000);
      } else if (item.kind === 'roundBar') {
        const diameter = Number(item.description.match(/Ø(\d+(?:\.\d+)?)/)?.[1]);
        coatingPerM = ((PI * diameter) / 1000) * (coatingRate(diameter) / 1000);
      }
    }
  }

  const totalPerM = plainKgPerM + coatingPerM;

  return {
    section,
    kind: item.kind,
    lengthM: length,
    quantity: qty,
    plainMassKg: round(plainKgPerM * length * qty),
    galvanizedMassKg: round((galvanize ? totalPerM : plainKgPerM) * length * qty),
    massKg: round((galvanize ? totalPerM : plainKgPerM) * length * qty),
    volumeCm3: round(((plainKgPerM / DENSITY) * 1000) * length * qty),
    unitMassKgPerM: round(totalPerM),
  };
}

/** Square washer, dimensions in millimetres. */
export function calculateSquareWasher({
  sideMm,
  thicknessMm,
  holeDiameterMm,
  quantity = 1,
  galvanize = true,
}: {
  sideMm: number;
  thicknessMm: number;
  holeDiameterMm: number;
  quantity?: number;
  galvanize?: boolean;
}): SquareWasherResult {
  const side = positive(sideMm, 'ضلع');
  const thickness = positive(thicknessMm, 'ضخامت');
  const hole = positive(holeDiameterMm, 'قطر سوراخ');
  const qty = positive(quantity, 'تعداد');

  if (hole >= side) throw new RangeError('قطر سوراخ باید از ضلع واشر کوچک‌تر باشد.');

  const areaMm2 = side * side - (PI / 4) * hole * hole;
  const volumeCm3 = (areaMm2 * thickness) / 1000;
  const plainKg = (volumeCm3 * DENSITY) / 1000;
  const surfaceM2 = (2 * areaMm2 + 4 * side * thickness + PI * hole * thickness) / 1e6;
  const galvanizedKg = plainKg + (galvanize ? (surfaceM2 * coatingRate(thickness)) / 1000 : 0);

  return {
    quantity: qty,
    volumeCm3: round(volumeCm3 * qty),
    plainMassKg: round(plainKg * qty),
    galvanizedMassKg: round(galvanizedKg * qty),
    massKg: round(galvanizedKg * qty),
    surfaceM2: round(surfaceM2 * qty),
  };
}

export const FASTENER_KIND_LABELS: Record<FastenerKind, string> = {
  bolt: 'پیچ شش‌گوش یک‌سر رزوه',
  stud: 'پیچ دوسر رزوه (بدون مهره)',
  nut: 'مهره شش‌گوش (DIN 934)',
  washer: 'واشر تخت گرد (DIN 125)',
};

/** Bolts/studs are picked from the catalogue; nuts/washers only need a size. */
export function fastenerSizes(kind: FastenerKind): FastenerSize[] {
  const sizes: FastenerSize[] = [];
  for (const item of FASTENERS) {
    if (item.type === FASTENER_KIND_LABELS[kind] && !sizes.includes(item.size)) sizes.push(item.size);
  }
  return sizes;
}

export function fastenerLengths(kind: FastenerKind, size: FastenerSize): number[] {
  return FASTENERS.filter(
    (item) => item.type === FASTENER_KIND_LABELS[kind] && item.size === size && item.lengthMm != null
  ).map((item) => item.lengthMm as number);
}

/** Catalogue rows for one fastener kind, optionally narrowed to one size. */
export function fastenerCatalogueCount(kind: FastenerKind, size?: FastenerSize): number {
  return FASTENERS.filter(
    (item) => item.type === FASTENER_KIND_LABELS[kind] && (!size || item.size === size)
  ).length;
}

/**
 * Geometric estimate of bolts, studs, nuts and round washers.
 * Dimensions come from the DIN table in the source spreadsheet.
 */
export function calculateFastener({
  type,
  size,
  lengthMm,
  quantity = 1,
  galvanize = true,
}: {
  type: FastenerKind;
  size: string;
  lengthMm?: number | null;
  quantity?: number;
  galvanize?: boolean;
}): FastenerResult {
  const dimensions = FASTENER_DIMENSIONS[size];
  if (!dimensions) throw new Error(`سایز ${size} در جدول ابعاد فایل منبع موجود نیست.`);

  const qty = positive(quantity, 'تعداد');
  let volumeCm3 = 0;
  let surfaceM2 = 0;

  if (type === 'bolt' || type === 'stud') {
    const length = positive(lengthMm, 'طول پیچ');
    // Cylindrical shank with the nominal diameter; the head exists only on bolts.
    volumeCm3 = ((PI / 4) * (dimensions.d / 10) ** 2) * (length / 10);
    surfaceM2 = PI * (dimensions.d / 1000) * (length / 1000);
    if (type === 'bolt') {
      const headVolume =
        0.866 * (dimensions.boltAcrossFlats / 10) ** 2 * (dimensions.headHeight / 10) * 0.95 -
        (PI / 4) * (dimensions.d / 10) ** 2 * (dimensions.headHeight / 10);
      volumeCm3 += headVolume;
      surfaceM2 +=
        (1.732 * dimensions.boltAcrossFlats ** 2 +
          3.464 * dimensions.boltAcrossFlats * dimensions.headHeight +
          PI * dimensions.d * dimensions.headHeight) /
        1e6;
    }
  } else if (type === 'nut') {
    volumeCm3 =
      0.866 * (dimensions.nutAcrossFlats / 10) ** 2 * (dimensions.nutHeight / 10) * 0.95 -
      (PI / 4) * (dimensions.d / 10) ** 2 * (dimensions.nutHeight / 10);
    surfaceM2 =
      (1.732 * dimensions.nutAcrossFlats ** 2 +
        3.464 * dimensions.nutAcrossFlats * dimensions.nutHeight +
        PI * dimensions.d * dimensions.nutHeight) /
      1e6;
  } else if (type === 'washer') {
    volumeCm3 =
      (PI / 4) * ((dimensions.washerOD / 10) ** 2 - (dimensions.washerID / 10) ** 2) * (dimensions.washerT / 10);
    surfaceM2 =
      ((PI / 2) * (dimensions.washerOD ** 2 - dimensions.washerID ** 2) +
        PI * (dimensions.washerOD + dimensions.washerID) * dimensions.washerT) /
      1e6;
  } else {
    throw new Error('نوع قلم باید پیچ، پیچ دوسر رزوه، مهره یا واشر باشد.');
  }

  const plainKg = (volumeCm3 * DENSITY) / 1000;
  const massKg = plainKg + (galvanize ? (surfaceM2 * GALVANIZING_G_PER_M2.fastener) / 1000 : 0);

  return {
    type,
    size,
    lengthMm: lengthMm ?? null,
    quantity: qty,
    volumeCm3: round(volumeCm3 * qty),
    surfaceM2: round(surfaceM2 * qty),
    plainMassKg: round(plainKg * qty),
    galvanizedMassKg: round(massKg * qty),
    massKg: round(massKg * qty),
  };
}

export type WeightSummary = {
  count: number;
  totalMassKg: number;
  totalVolumeCm3: number;
  totalVolumeM3: number;
};

/** Totals for a bill of accessories. Volume may be missing for some items. */
export function summarizeWeights(
  items: { massKg: number; volumeCm3?: number | null }[]
): WeightSummary {
  let mass = 0;
  let volume = 0;
  for (const item of items) {
    mass += Number(item.massKg) || 0;
    volume += Number(item.volumeCm3) || 0;
  }
  return {
    count: items.length,
    totalMassKg: round(mass),
    totalVolumeCm3: round(volume),
    totalVolumeM3: round(volume / 1e6, 6),
  };
}

/** Purchase groups used for the split totals. */
export type WeightGroup = 'insulator' | 'steel' | 'fastener';

export const WEIGHT_GROUPS: readonly WeightGroup[] = ['insulator', 'steel', 'fastener'];

export const WEIGHT_GROUP_LABELS: Record<WeightGroup, string> = {
  insulator: 'مقره',
  steel: 'فولاد (نبشی، ناودانی، تسمه، میلگرد)',
  fastener: 'پیچ و مهره و واشر',
};

/** One line of the bill, in the shape the screen and the local store share. */
export type WeightLineItem = {
  id: string;
  label: string;
  detail: string;
  massKg: number;
  volumeCm3: number | null;
  group: WeightGroup;
};

export type WeightGroupSummary = WeightSummary & {
  group: WeightGroup;
  label: string;
};

/** Totals per group, in a fixed order, so empty groups stay visible. */
export function summarizeWeightsByGroup(
  items: { massKg: number; volumeCm3?: number | null; group: WeightGroup }[]
): WeightGroupSummary[] {
  return WEIGHT_GROUPS.map((group) => ({
    group,
    label: WEIGHT_GROUP_LABELS[group],
    ...summarizeWeights(items.filter((item) => item.group === group)),
  }));
}

/** Plain JSON rows for AsyncStorage drafts and history payloads. */
export function serializeWeightItems(items: WeightLineItem[]): Record<string, unknown>[] {
  return items.map((item) => ({
    id: item.id,
    label: item.label,
    detail: item.detail,
    massKg: item.massKg,
    volumeCm3: item.volumeCm3,
    group: item.group,
  }));
}

function storedText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

/**
 * Reads a stored bill back, dropping anything malformed instead of letting a
 * corrupt draft break the screen. Unknown groups and non-numeric masses are
 * rejected; a missing volume becomes null (some insulators have no envelope).
 */
export function parseWeightLineItems(raw: unknown): WeightLineItem[] {
  if (!Array.isArray(raw)) return [];

  const items: WeightLineItem[] = [];

  raw.forEach((row, index) => {
    if (!row || typeof row !== 'object') return;

    const record = row as Record<string, unknown>;
    const group = record.group;
    if (group !== 'insulator' && group !== 'steel' && group !== 'fastener') return;

    const massKg = Number(record.massKg);
    if (!Number.isFinite(massKg)) return;

    const rawVolume = record.volumeCm3;
    const volume = rawVolume === null || rawVolume === undefined ? null : Number(rawVolume);

    items.push({
      id: storedText(record.id, `stored-${index + 1}`),
      label: storedText(record.label, 'قلم بدون نام'),
      detail: typeof record.detail === 'string' ? record.detail : '',
      massKg,
      volumeCm3: volume !== null && Number.isFinite(volume) ? volume : null,
      group,
    });
  });

  return items;
}

function reportNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  return String(Number(value.toFixed(digits)));
}

/**
 * The printable report of one bill: line items, grand totals and the split
 * totals per purchase group. Kept out of the screen so a Node test can check
 * the exact rows the PDF receives.
 */
export function buildWeightsReportPayload(
  items: WeightLineItem[],
  meta: { title: string; subtitle: string }
): ReportPayload {
  const summary = summarizeWeights(items);
  const groups = summarizeWeightsByGroup(items);

  return {
    title: meta.title,
    subtitle: meta.subtitle,
    sections: [
      {
        title: 'اقلام محاسبه‌شده',
        rows: items.length
          ? items.map((item) => ({
              label: item.label,
              value: `${reportNumber(item.massKg, 3)} kg · ${
                item.volumeCm3 == null ? '—' : `${reportNumber(item.volumeCm3, 1)} cm³`
              }`,
            }))
          : [{ label: 'وضعیت', value: 'قلمی ثبت نشده است.' }],
      },
      {
        title: 'جمع کل',
        rows: [
          { label: 'تعداد اقلام', value: reportNumber(summary.count) },
          { label: 'وزن کل', value: `${reportNumber(summary.totalMassKg, 3)} kg` },
          { label: 'حجم کل', value: `${reportNumber(summary.totalVolumeCm3, 1)} cm³` },
          { label: 'حجم کل (متر مکعب)', value: `${reportNumber(summary.totalVolumeM3, 6)} m³` },
        ],
        note: 'حجم مقره، حجم محیطی استوانه‌ای است و حجم واقعی ماده مقره نیست.',
      },
      {
        title: 'جمع‌های تفکیک‌شده',
        rows: groups.map((group) => ({
          label: group.label,
          value: `${reportNumber(group.totalMassKg, 3)} kg · ${reportNumber(group.totalVolumeCm3, 1)} cm³ · ${reportNumber(group.count)} قلم`,
        })),
        note: 'پیچ و مهره و واشر چهارگوش در یک گروه آمده‌اند؛ اقلام بدون حجم ثبت‌شده در عدد حجم شمرده نمی‌شوند.',
      },
    ],
    notes: WEIGHT_NOTES,
  };
}

/**
 * Excel export of one bill (UTF-8 with BOM and CRLF, which Excel opens
 * directly). Line items come first, then the grand totals and the split totals
 * per purchase group, so the spreadsheet carries the same numbers as the PDF
 * without any formatting that would turn them into text.
 */
export function buildWeightsCsv(
  items: WeightLineItem[],
  meta: { title: string; generatedAt?: Date }
): string {
  const summary = summarizeWeights(items);
  const groups = summarizeWeightsByGroup(items);
  return buildCsvDocument(
    meta.title,
    [
      {
        columns: ['گروه', 'شرح قلم', 'جزئیات', 'وزن (kg)', 'حجم (cm³)'],
        rows: items.map((item) => [
          WEIGHT_GROUP_LABELS[item.group],
          item.label,
          item.detail,
          csvNumber(item.massKg),
          item.volumeCm3 == null ? '' : csvNumber(item.volumeCm3),
        ]),
      },
      {
        heading: 'جمع کل',
        rows: [
          ['تعداد اقلام', csvNumber(summary.count)],
          ['وزن کل (kg)', csvNumber(summary.totalMassKg)],
          ['حجم کل (cm³)', csvNumber(summary.totalVolumeCm3)],
          ['حجم کل (m³)', csvNumber(summary.totalVolumeM3)],
        ],
      },
      {
        heading: 'جمع‌های تفکیک‌شده',
        columns: ['گروه', 'تعداد (قلم)', 'وزن (kg)', 'حجم (cm³)'],
        rows: groups.map((group) => [
          group.label,
          csvNumber(group.count),
          csvNumber(group.totalMassKg),
          csvNumber(group.totalVolumeCm3),
        ]),
      },
    ],
    meta.generatedAt ?? new Date()
  );
}
