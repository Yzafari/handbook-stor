/**
 * Central pole catalogue.
 *
 * Every capacity and dimension comes from data/poles.json. Values are sample
 * catalogue figures and must be matched against the manufacturer catalogue and
 * the utility standard before design use.
 */

import rawPoles from '../data/poles.json' with { type: 'json' };

export type PoleCategory = 'Concrete' | 'Steel' | 'Wood';

export type PoleSpec = {
  id: string;
  nameFa: string;
  category: PoleCategory;
  categoryLabel: string;
  heightM: number;
  embedDepthM: number;
  effectiveHeightM: number;
  allowableMomentDaNm: number;
  ultimateMomentDaNm: number;
  allowableTopLoadDaN: number;
  topDiameterMm: number;
  bottomDiameterMm: number;
  weightDaN: number;
  safetyFactor: number;
  note: string;
};

type PoleRecord = {
  id: string;
  name_fa: string;
  category: PoleCategory;
  height_m: number;
  embed_depth_m: number;
  effective_height_m: number;
  allowable_moment_daNm: number;
  ultimate_moment_daNm: number;
  allowable_top_load_daN: number;
  top_diameter_mm: number;
  bottom_diameter_mm: number;
  weight_daN: number;
  safety_factor: number;
  note?: string;
};

export const POLE_CATEGORY_LABELS: Record<PoleCategory, string> = {
  Concrete: 'بتنی',
  Steel: 'فلزی',
  Wood: 'چوبی',
};

function toSpec(record: PoleRecord): PoleSpec {
  return {
    id: record.id,
    nameFa: record.name_fa,
    category: record.category,
    categoryLabel: POLE_CATEGORY_LABELS[record.category] ?? record.category,
    heightM: Number(record.height_m),
    embedDepthM: Number(record.embed_depth_m),
    effectiveHeightM: Number(record.effective_height_m),
    allowableMomentDaNm: Number(record.allowable_moment_daNm),
    ultimateMomentDaNm: Number(record.ultimate_moment_daNm),
    allowableTopLoadDaN: Number(record.allowable_top_load_daN),
    topDiameterMm: Number(record.top_diameter_mm),
    bottomDiameterMm: Number(record.bottom_diameter_mm),
    weightDaN: Number(record.weight_daN),
    safetyFactor: Number(record.safety_factor),
    note: record.note ?? 'مقادیر باید با کاتالوگ سازنده/ضوابط توزیع تطبیق داده شود',
  };
}

const specs = (rawPoles as PoleRecord[]).map(toSpec);

export const POLE_LIST: PoleSpec[] = specs;

export const POLES: Record<string, PoleSpec> = Object.fromEntries(
  specs.map((spec) => [spec.id, spec])
);

export function getPole(id: string | null | undefined): PoleSpec | null {
  if (!id) return null;
  return POLES[id] ?? null;
}

export type ManualPoleInput = {
  name?: string;
  effectiveHeightM: number;
  allowableMomentDaNm: number;
  topDiameterMm?: number;
  bottomDiameterMm?: number;
  weightDaN?: number;
};

/** Builds a one-off pole from the user's manual entry (not saved to the catalogue). */
export function createManualPole(input: ManualPoleInput): PoleSpec {
  const effectiveHeightM = Number(input.effectiveHeightM);
  const allowableMomentDaNm = Number(input.allowableMomentDaNm);

  for (const [label, value] of [
    ['ارتفاع مفید پایه', effectiveHeightM],
    ['ظرفیت خمشی مجاز پایه', allowableMomentDaNm],
  ] as [string, number][]) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`${label} باید عددی بزرگ‌تر از صفر باشد.`);
    }
  }

  return {
    id: 'manual',
    nameFa: input.name?.trim() || 'پایه دستی (مشخصات ورودی کاربر)',
    category: 'Concrete',
    categoryLabel: 'ورود دستی',
    heightM: effectiveHeightM,
    embedDepthM: 0,
    effectiveHeightM,
    allowableMomentDaNm,
    ultimateMomentDaNm: allowableMomentDaNm * 2,
    allowableTopLoadDaN: 0,
    topDiameterMm: Number(input.topDiameterMm) > 0 ? Number(input.topDiameterMm) : 0,
    bottomDiameterMm: Number(input.bottomDiameterMm) > 0 ? Number(input.bottomDiameterMm) : 0,
    weightDaN: Number(input.weightDaN) > 0 ? Number(input.weightDaN) : 0,
    safetyFactor: 2,
    note: 'مشخصات واردشده توسط کاربر',
  };
}
