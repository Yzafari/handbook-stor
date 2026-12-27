/**
 * Central pole catalogue.
 *
 * Every physical value comes from data/poles.json. No pole numbers are kept
 * in code; the engine and the screens only read this module.
 */

import rawPoles from '../data/poles.json' with { type: 'json' };

export type PoleCategory = 'Concrete' | 'Steel' | 'Wood';

export type PoleRecord = {
  id: string;
  name_fa: string;
  name_en?: string;
  category: PoleCategory;
  height_m: number;
  embed_depth_m: number;
  effective_height_m: number;
  allowable_top_load_daN: number;
  allowable_moment_daNm: number;
  ultimate_moment_daNm?: number;
  top_diameter_mm?: number;
  bottom_diameter_mm?: number;
  weight_daN?: number;
  safety_factor?: number;
  note?: string;
};

export type PoleSpec = {
  key: string;
  id: string;
  name: string;
  nameFa: string;
  nameEn: string;
  category: PoleCategory;
  categoryLabel: string;
  height: number;
  embedDepth: number;
  effectiveHeight: number;
  allowableTopLoad: number;
  allowableMoment: number;
  ultimateMoment: number;
  topDiameter: number;
  bottomDiameter: number;
  weight: number;
  safetyFactor: number;
  note: string;
  // backward-compat aliases
  length?: number;
  strength?: number;
  heightM?: number;
  embedDepthM?: number;
  effectiveHeightM?: number;
  allowableMomentDaNm?: number;
  topDiameterMm?: number;
  bottomDiameterMm?: number;
  weightDaN?: number;
  allowableTopLoadDaN?: number;
};

export const POLE_CATEGORY_LABELS: Record<PoleCategory, string> = {
  Concrete: 'بتنی',
  Steel: 'فلزی',
  Wood: 'چوبی',
};

export function toSpec(record: PoleRecord): PoleSpec {
  const height = Number(record.height_m ?? 0);
  const embed = Number(record.embed_depth_m ?? 0);
  const eff = Number(record.effective_height_m ?? height - embed);
  const topD = Number(record.top_diameter_mm ?? 0) / 1000;
  const botD = Number(record.bottom_diameter_mm ?? 0) / 1000;
  return {
    key: record.id,
    id: record.id,
    name: record.name_fa,
    nameFa: record.name_fa,
    nameEn: record.name_en ?? record.name_fa,
    category: record.category,
    categoryLabel: POLE_CATEGORY_LABELS[record.category] ?? record.category,
    height,
    embedDepth: embed,
    effectiveHeight: eff > 0 ? eff : height - embed,
    allowableTopLoad: Number(record.allowable_top_load_daN ?? 0),
    allowableMoment: Number(record.allowable_moment_daNm ?? 0),
    ultimateMoment: Number(record.ultimate_moment_daNm ?? record.allowable_moment_daNm ?? 0),
    topDiameter: topD > 0 ? topD : 0.17,
    bottomDiameter: botD > 0 ? botD : 0.17 + 0.015 * height,
    weight: Number(record.weight_daN ?? 0),
    safetyFactor: Number(record.safety_factor ?? 1.0),
    note: record.note ?? '',
    // Backward-compatible aliases used by sag-tension tooling.
    length: height,
    strength: Number(record.allowable_top_load_daN ?? 0),
    heightM: height,
    embedDepthM: embed,
    effectiveHeightM: eff > 0 ? eff : height - embed,
    allowableMomentDaNm: Number(record.allowable_moment_daNm ?? 0),
    topDiameterMm: Number(record.top_diameter_mm ?? 0) > 0 ? Number(record.top_diameter_mm) : 170,
    bottomDiameterMm: Number(record.bottom_diameter_mm ?? 0) > 0 ? Number(record.bottom_diameter_mm) : 280,
    weightDaN: Number(record.weight_daN ?? 0),
    allowableTopLoadDaN: Number(record.allowable_top_load_daN ?? 0),
  };
}

const specs = (rawPoles as PoleRecord[]).map(toSpec);

export const POLE_LIST: PoleSpec[] = specs;

export const POLES: Record<string, PoleSpec> = Object.fromEntries(
  specs.map((spec) => [spec.key, spec])
);

export const LEGACY_POLE_ALIASES: Record<string, string> = {
  p1: 'concrete_9_300',
  p2: 'concrete_9_400',
  p3: 'concrete_12_400',
  p4: 'concrete_12_600',
  p5: 'concrete_12_800',
};

for (const [alias, id] of Object.entries(LEGACY_POLE_ALIASES)) {
  if (POLES[id] && !POLES[alias]) POLES[alias] = POLES[id];
}

export function getPole(key: string | undefined | null): PoleSpec | null {
  if (!key) return null;
  return POLES[key] ?? POLES[LEGACY_POLE_ALIASES[key]] ?? null;
}

export function searchPoles(options: { query?: string; category?: PoleCategory | 'all' } = {}): PoleSpec[] {
  const query = (options.query ?? '').trim().toLowerCase();
  return specs.filter((spec) => {
    if (options.category && options.category !== 'all' && spec.category !== options.category) return false;
    if (!query) return true;
    return (
      spec.nameFa.toLowerCase().includes(query) ||
      spec.nameEn.toLowerCase().includes(query) ||
      spec.id.toLowerCase().includes(query) ||
      spec.category.toLowerCase().includes(query)
    );
  });
}

export type ManualPoleInput = {
  name?: string;
  height?: number;
  embedDepth?: number;
  allowableTopLoad?: number;
  allowableMoment?: number;
  topDiameter?: number;
  bottomDiameter?: number;
  // backward-compat aliases
  heightM?: number;
  length?: number;
  embedDepthM?: number;
  effectiveHeightM?: number;
  effectiveHeight?: number;
  allowableTopLoadDaN?: number;
  strength?: number;
  allowableMomentDaNm?: number;
  topDiameterMm?: number;
  bottomDiameterMm?: number;
  weightDaN?: number;
};

export function createManualPole(input: ManualPoleInput): PoleSpec {
  const height = Number(input.height ?? input.heightM ?? input.length ?? input.effectiveHeightM ?? 0);
  let embed = Number(input.embedDepth ?? input.embedDepthM);
  if (!Number.isFinite(embed) || embed <= 0) {
    const eff = Number(input.effectiveHeight ?? input.effectiveHeightM);
    if (Number.isFinite(eff) && eff > 0 && height > eff) embed = height - eff;
    else embed = 0;
  }
  const moment = Number(input.allowableMoment ?? input.allowableMomentDaNm);
  let topLoad = Number(input.allowableTopLoad ?? input.allowableTopLoadDaN ?? input.strength);
  if (!Number.isFinite(topLoad) || topLoad <= 0) {
    if (Number.isFinite(moment) && moment > 0 && height > 0) topLoad = moment / height;
    else topLoad = NaN;
  }
  const topDiameterM = Number(input.topDiameter ?? (Number(input.topDiameterMm) > 0 ? Number(input.topDiameterMm) / 1000 : NaN));
  const bottomDiameterM = Number(input.bottomDiameter ?? (Number(input.bottomDiameterMm) > 0 ? Number(input.bottomDiameterMm) / 1000 : NaN));
  if (!Number.isFinite(embed) || embed < 0) throw new Error('عمق دفن باید عددی بزرگ‌تر یا مساوی صفر باشد.');
  for (const [label, value] of [
    ['ارتفاع', height],
    ['بار نوک مجاز', topLoad],
    ['گشتاور مجاز', moment],
  ] as [string, number][]) {
    if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} باید عددی بزرگ‌تر از صفر باشد.`);
  }
  const eff = height - embed;
  if (!(eff > 0)) throw new Error('ارتفاع مفید باید بزرگ‌تر از صفر باشد.');
  return {
    key: 'manual',
    id: 'manual',
    name: input.name?.trim() || 'پایه دستی (مشخصات ورودی کاربر)',
    nameFa: input.name?.trim() || 'پایه دستی (مشخصات ورودی کاربر)',
    nameEn: 'Manual pole',
    category: 'Concrete',
    categoryLabel: 'ورود دستی',
    height,
    embedDepth: embed,
    effectiveHeight: eff,
    allowableTopLoad: topLoad,
    allowableMoment: moment,
    ultimateMoment: moment,
    topDiameter: Number.isFinite(topDiameterM) && topDiameterM > 0 ? topDiameterM : 0.17,
    bottomDiameter: Number.isFinite(bottomDiameterM) && bottomDiameterM > 0 ? bottomDiameterM : 0.17 + 0.015 * height,
    weight: 0,
    safetyFactor: 1.0,
    note: 'مشخصات واردشده توسط کاربر',
    length: height,
    strength: topLoad,
    heightM: height,
    embedDepthM: embed,
    effectiveHeightM: eff,
    allowableMomentDaNm: moment,
    topDiameterMm: Number.isFinite(topDiameterM) && topDiameterM > 0 ? topDiameterM*1000 : 170,
    bottomDiameterMm: Number.isFinite(bottomDiameterM) && bottomDiameterM > 0 ? bottomDiameterM*1000 : 280,
    weightDaN: 0,
    allowableTopLoadDaN: topLoad,
  };
}