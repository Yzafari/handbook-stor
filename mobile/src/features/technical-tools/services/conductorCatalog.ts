/**
 * Central conductor / cable catalogue.
 *
 * Every physical and mechanical value comes from data/conductors.json. No
 * conductor numbers are kept in code; the engine and the screens only read
 * this module.
 */

import rawConductors from '../data/conductors.json' with { type: 'json' };

export type ConductorCategory =
  | 'ACSR'
  | 'AAAC'
  | 'AAC'
  | 'Cu'
  | 'ABC_LV'
  | 'MV_COVERED'
  | 'UG_LV'
  | 'UG_MV';

export type ConductorStructure = {
  phase_area_mm2?: number;
  phase_count?: number;
  messenger_area_mm2?: number;
  total_area_mm2?: number;
  conductor_material?: string;
  insulation?: string;
};

export type ConductorRecord = {
  id: string;
  name_fa: string;
  name_en: string;
  category: ConductorCategory;
  voltage_kv?: number;
  structure?: ConductorStructure;
  area_al_mm2?: number;
  area_st_mm2?: number;
  total_area_mm2?: number;
  diameter_mm: number;
  weight_kg_per_km: number;
  weight_daN_per_m: number;
  uts_daN: number;
  uts_basis?: string;
  uts_note?: string;
  elastic_modulus_daN_mm2: number;
  alpha_1_C: number;
  r20_ohm_per_km?: number;
  x_ohm_per_km?: number;
  ampacity_air_A?: number;
  ampacity_ground_A?: number;
  /** Maximum recommended span for this conductor/cable, m. */
  max_span_m?: number;
  /** Minimum conductor clearance above ground, m. */
  min_clearance_m?: number;
  source?: string;
};

export type ConductorSpec = {
  /** Stable key used by the calculation engines and saved history. */
  key: string;
  id: string;
  name: string;
  nameFa: string;
  nameEn: string;
  category: ConductorCategory;
  categoryLabel: string;
  network: 'LV' | 'MV';
  voltageKv: number;
  /** Mechanical cross section used for stress: messenger area for ABC, total area otherwise. */
  area: number;
  areaAl: number;
  areaSt: number;
  phaseArea: number;
  messengerArea: number;
  diameter: number;
  /** Weight per metre in daN/m, straight from the catalogue. */
  weight: number;
  weightKgPerKm: number;
  uts: number;
  utsBasis: string;
  utsNote: string;
  elasticModulus: number;
  expansion: number;
  r20: number;
  x: number;
  ampacityAir: number;
  ampacityGround: number;
  /** Maximum recommended span for this conductor/cable, m. */
  maxSpanM: number;
  /** Minimum conductor clearance above ground, m. */
  minClearanceM: number;
  /** Conductors per phase string exposed to wind (3 for bare phase conductors, 1 for a bundle). */
  circuits: number;
  /** Number of conductor strings that carry wind load: 3 for bare 3-phase lines, 1 for one cable/bundle (ABC, covered bundle). */
  windedConductors: number;
  /** True when the entry has enough data for sag/tension and pole mechanics. */
  calculable: boolean;
  source: string;
  structure?: ConductorStructure;
};

export const CONDUCTOR_CATEGORY_LABELS: Record<ConductorCategory, string> = {
  ACSR: 'ACSR (فولاد-آلومینیوم)',
  AAAC: 'AAAC (آلیاژ آلومینیوم)',
  AAC: 'AAC (آلومینیوم خالص)',
  Cu: 'مسی (Cu)',
  ABC_LV: 'کابل خودنگهدار فشار ضعیف (ABC)',
  MV_COVERED: 'کابل روکش‌دار هوایی فشار متوسط',
  UG_LV: 'کابل زمینی فشار ضعیف (NYY)',
  UG_MV: 'کابل زمینی فشار متوسط (N2XSY)',
};

export const CONDUCTOR_CATEGORIES: { key: ConductorCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: 'ACSR', label: 'ACSR' },
  { key: 'AAAC', label: 'AAAC' },
  { key: 'AAC', label: 'AAC' },
  { key: 'Cu', label: 'مسی' },
  { key: 'ABC_LV', label: 'ABC فشار ضعیف' },
  { key: 'MV_COVERED', label: 'روکش‌دار MV' },
  { key: 'UG_LV', label: 'زمینی LV' },
  { key: 'UG_MV', label: 'زمینی MV' },
];

const BARE_CATEGORIES: ConductorCategory[] = ['ACSR', 'AAAC', 'AAC', 'Cu'];

function toSpec(record: ConductorRecord): ConductorSpec {
  const structure = record.structure;
  const isAbc = record.category === 'ABC_LV';
  const messengerArea = Number(structure?.messenger_area_mm2 ?? 0);
  const phaseArea = Number(structure?.phase_area_mm2 ?? record.total_area_mm2 ?? 0);
  const totalArea = Number(
    record.total_area_mm2 ??
      structure?.total_area_mm2 ??
      (record.area_al_mm2 ?? 0) + (record.area_st_mm2 ?? 0)
  );
  const area = isAbc && messengerArea > 0 ? messengerArea : totalArea || phaseArea;
  const voltageKv = Number(record.voltage_kv ?? 1);
  const uts = Number(record.uts_daN ?? 0);
  const elasticModulus = Number(record.elastic_modulus_daN_mm2 ?? 0);
  const expansion = Number(record.alpha_1_C ?? 0);
  const isBare = BARE_CATEGORIES.includes(record.category);

  return {
    key: record.id,
    id: record.id,
    name: record.name_fa,
    nameFa: record.name_fa,
    nameEn: record.name_en,
    category: record.category,
    categoryLabel: CONDUCTOR_CATEGORY_LABELS[record.category] ?? record.category,
    network: voltageKv <= 1 ? 'LV' : 'MV',
    voltageKv,
    area,
    areaAl: Number(record.area_al_mm2 ?? 0),
    areaSt: Number(record.area_st_mm2 ?? 0),
    phaseArea,
    messengerArea,
    diameter: Number(record.diameter_mm ?? 0),
    weight: Number(record.weight_daN_per_m ?? 0),
    weightKgPerKm: Number(record.weight_kg_per_km ?? 0),
    uts,
    utsBasis: record.uts_basis ?? 'conductor',
    utsNote: record.uts_note ?? record.source ?? '',
    elasticModulus,
    expansion,
    r20: Number(record.r20_ohm_per_km ?? 0),
    x: Number(record.x_ohm_per_km ?? 0),
    ampacityAir: Number(record.ampacity_air_A ?? 0),
    ampacityGround: Number(record.ampacity_ground_A ?? 0),
    maxSpanM: Number(record.max_span_m ?? 0) > 0 ? Number(record.max_span_m) : voltageKv <= 1 ? 40 : 70,
    minClearanceM: Number(record.min_clearance_m ?? 0) > 0 ? Number(record.min_clearance_m) : voltageKv <= 1 ? 5.5 : 6,
    circuits: isBare ? 3 : 1,
    windedConductors: isBare ? 3 : 1,
    calculable:
      uts > 0 && elasticModulus > 0 && expansion > 0 && area > 0 && Number(record.diameter_mm) > 0 &&
      Number(record.weight_daN_per_m) > 0,
    source: record.source ?? record.uts_note ?? 'کاتالوگ سازنده',
    structure,
  };
}

const specs = (rawConductors as ConductorRecord[]).map(toSpec);

export const CONDUCTOR_LIST: ConductorSpec[] = specs;

export const CONDUCTORS: Record<string, ConductorSpec> = Object.fromEntries(
  specs.map((spec) => [spec.id, spec])
);

/** Old keys stored in history / existing screens map to the corrected catalogue ids. */
export const LEGACY_CONDUCTOR_ALIASES: Record<string, string> = {
  lv1: 'abc_3x70_54_6',
  lv2: 'abc_3x95_54_6',
  mv1: 'acsr_rabbit',
  mv2: 'acsr_dog',
  mv3: 'acsr_150_25',
};

// Legacy keys stay resolvable for saved history and older callers.
for (const [alias, id] of Object.entries(LEGACY_CONDUCTOR_ALIASES)) {
  if (CONDUCTORS[id] && !CONDUCTORS[alias]) CONDUCTORS[alias] = CONDUCTORS[id];
}

export function getConductor(key: string | undefined | null): ConductorSpec | null {
  if (!key) return null;
  return CONDUCTORS[key] ?? CONDUCTORS[LEGACY_CONDUCTOR_ALIASES[key]] ?? null;
}

/** Ids that can be used for sag/tension and pole mechanics. */
export const CONDUCTOR_KEYS: string[] = specs.filter((spec) => spec.calculable).map((spec) => spec.id);

export function searchConductors(options: {
  query?: string;
  category?: ConductorCategory | 'all';
  network?: 'LV' | 'MV';
  calculableOnly?: boolean;
} = {}): ConductorSpec[] {
  const query = (options.query ?? '').trim().toLowerCase();
  return specs.filter((spec) => {
    if (options.network && spec.network !== options.network) return false;
    if (options.calculableOnly && !spec.calculable) return false;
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

export type ManualConductorInput = {
  name?: string;
  area: number;
  diameter: number;
  /** Weight per unit length, daN/m. */
  weightDaNPerM: number;
  utsDaN: number;
  elasticModulus: number;
  alpha: number;
  r20?: number;
  x?: number;
};

/** Builds a one-off conductor from the user's manual entry (not saved to the catalogue). */
export function createManualConductor(input: ManualConductorInput): ConductorSpec {
  const area = Number(input.area);
  const diameter = Number(input.diameter);
  const weight = Number(input.weightDaNPerM);
  const uts = Number(input.utsDaN);
  const elasticModulus = Number(input.elasticModulus);
  const alpha = Number(input.alpha);

  for (const [label, value] of [
    ['سطح مقطع', area],
    ['قطر', diameter],
    ['وزن واحد', weight],
    ['بار گسیختگی (UTS)', uts],
    ['مدول الاستیسیته', elasticModulus],
    ['ضریب انبساط', alpha],
  ] as [string, number][]) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`${label} باید عددی بزرگ‌تر از صفر باشد.`);
    }
  }

  return {
    key: 'manual',
    id: 'manual',
    name: input.name?.trim() || 'هادی دستی (مشخصات ورودی کاربر)',
    nameFa: input.name?.trim() || 'هادی دستی (مشخصات ورودی کاربر)',
    nameEn: 'Manual conductor',
    category: 'ACSR',
    categoryLabel: 'ورود دستی',
    network: 'MV',
    voltageKv: 20,
    area,
    areaAl: area,
    areaSt: 0,
    phaseArea: area,
    messengerArea: 0,
    diameter,
    weight,
    weightKgPerKm: Number((weight * 1000 / 0.981).toFixed(2)),
    uts,
    utsBasis: 'conductor',
    utsNote: 'مشخصات واردشده توسط کاربر',
    elasticModulus,
    expansion: alpha,
    r20: Number.isFinite(Number(input.r20)) ? Number(input.r20) : 0,
    x: Number.isFinite(Number(input.x)) ? Number(input.x) : 0,
    ampacityAir: 0,
    ampacityGround: 0,
    maxSpanM: 70,
    minClearanceM: 6,
    circuits: 3,
    windedConductors: 3,
    calculable: true,
    source: 'ورود دستی کاربر',
  };
}
