/**
 * Concrete pole calculation reference for distribution networks.
 *
 * IMPORTANT: the "length/strength" string below (for example 12/400) is a
 * CALCULATION code derived by this app from the pole length and nominal tip
 * strength. It is NOT the official manufacturer code and NOT the utility's
 * official code. Those official codes are printed on the pole nameplate, in
 * the factory catalogue and in the utility standard, and they are deliberately
 * absent from this tool: nothing here can be quoted on a purchase order or a
 * delivery document.
 *
 * The geometry comes from the same taper model the pit calculator uses: a
 * 15 mm/m conicity and a tip diameter of 0.15 m + 0.00005 m per daN of
 * strength, with the embedment of 10% of the length plus 0.6 m. These are
 * calculation values and must be checked against the delivered pole and the
 * utility standard before design use.
 */

import { defaultPoleDiameters, PIT_POLE_LENGTH_USES } from './pit-volume.service.ts';

/** Pole lengths offered by the calculators, m. */
export const POLE_CODE_LENGTHS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18];

/** Nominal tip strengths, daN. */
export const POLE_CODE_STRENGTHS = [200, 300, 400, 600, 800, 1000];

/** Conicity of the tapered pole, mm per metre. */
export const POLE_CONICITY_MM_PER_M = 15;

export type PoleCodeRecord = {
  /** Calculation code in length/strength form, e.g. "12/400". Not official. */
  calculationCode: string;
  /**
   * Official manufacturer / utility code. Always null here, on purpose: the
   * tool never invents one, and the real code must come from the pole
   * nameplate, the factory catalogue or the utility standard.
   */
  officialCode: null;
  lengthM: number;
  strengthDaN: number;
  /** Tip diameter, mm. */
  tipDiameterMm: number;
  /** Butt (ground-level) diameter, mm. */
  buttDiameterMm: number;
  conicityMmPerM: number;
  /** Embedded depth, m. */
  embedmentM: number;
  /** Height above ground, m. */
  freeHeightM: number;
  /** Common use of this pole length, from the pit calculator. */
  usage: string;
};

/**
 * Normalizes Persian and Arabic digits to Latin and drops whitespace, so
 * "۱۲ / ۴۰۰" and "12/400" search the same code.
 */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/\s+/g, '');
}

/** Calculation code only: length/strength, e.g. 12/400. Never an official code. */
export function formatCalculationCode(lengthM: number, strengthDaN: number): string {
  return `${lengthM}/${strengthDaN}`;
}

/** Every length × strength combination with its geometry. */
export function buildPoleCodeTable(): PoleCodeRecord[] {
  const records: PoleCodeRecord[] = [];

  for (const lengthM of POLE_CODE_LENGTHS) {
    const usage = PIT_POLE_LENGTH_USES[lengthM] ?? 'کاربرد سفارشی';
    const embedmentM = Number((0.1 * lengthM + 0.6).toFixed(2));

    for (const strengthDaN of POLE_CODE_STRENGTHS) {
      const diameters = defaultPoleDiameters(lengthM, strengthDaN);

      records.push({
        calculationCode: formatCalculationCode(lengthM, strengthDaN),
        officialCode: null,
        lengthM,
        strengthDaN,
        tipDiameterMm: Math.round(diameters.diameter2 * 1000),
        buttDiameterMm: Math.round(diameters.diameter1 * 1000),
        conicityMmPerM: POLE_CONICITY_MM_PER_M,
        embedmentM,
        freeHeightM: Number((lengthM - embedmentM).toFixed(2)),
        usage,
      });
    }
  }

  return records;
}

/**
 * Filters the table by a free-text code query ("12/400", "400", "۱۲") and/or
 * one length. An empty query keeps every strength of the chosen length.
 */
export function filterPoleCodes(
  records: PoleCodeRecord[],
  filters: { query?: string; lengthM?: number } = {}
): PoleCodeRecord[] {
  const query = normalizeDigits(filters.query ?? '').replace(/\s+/g, '');

  return records.filter((record) => {
    if (filters.lengthM && record.lengthM !== filters.lengthM) return false;
    if (!query) return true;

    return (
      record.calculationCode.includes(query) ||
      String(record.lengthM) === query ||
      String(record.strengthDaN) === query
    );
  });
}

export const POLE_CODE_DISCLAIMER =
  'کد این ابزار یک کد محاسباتی است (طول/مقاومت نوک) و کد رسمی کارخانه یا شرکت توزیع نیست. برای خرید، تحویل و استناد، فقط کد پلاک پایه، کاتالوگ سازنده و استاندارد شرکت توزیع معتبر است.';

export const OFFICIAL_CODE_NOTE =
  'کد رسمی کارخانه و شرکت توزیع در این ابزار ثبت نشده است؛ آن را از پلاک روی پایه، کاتالوگ سازنده یا استاندارد شرکت توزیع بردارید و جداگانه یادداشت کنید.';

export const POLE_CODE_NOTES = [
  'کد نمایش‌داده‌شده محاسباتی است و از «طول/مقاومت نوک» ساخته می‌شود؛ کد رسمی کارخانه یا شرکت توزیع نیست و در این ابزار خالی (ثبت‌نشده) است.',
  'قطر نوک، قطر کف و شیب ۱۵ میلی‌متر بر متر از مدل مخروطی همین برنامه محاسبه شده‌اند و تخمینی هستند؛ قطر پایهٔ تحویل‌شده را اندازه بگیرید.',
  'عمق نصب ۱۰٪ طول به‌علاوهٔ ۰٫۶ متر است؛ عمق نهایی باید با ضوابط خط و شرایط خاک تأیید شود.',
  'کد اختصاصی کارخانه و شرکت توزیع ممکن است با این کد محاسباتی متفاوت باشد؛ مشخصات فنی را از کاتالوگ رسمی بگیرید.',
  'این جدول مرجع محاسباتی است و جایگزین استاندارد و تأیید مهندس طراح نیست.',
];
