/**
 * Excavation pit, pole and backfill volumes for distribution poles.
 *
 * The pit is a prism (rectangular or cylindrical). The pole inside it is a
 * frustum described by two measured diameters, so the volumes below the
 * ground line follow the real taper. Excavation volume is the full prism;
 * backfill is split into a lower stone layer and an upper sand-cement mortar
 * layer after subtracting the pole volume.
 *
 * Ported 1:1 from the supplied simulator; default diameters are estimates.
 */

import { buildCsvDocument, csvNumber } from '../utils/csv.ts';

export type PitShape = 'rect' | 'circ';

export const PIT_POLE_LENGTHS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18];
export const PIT_POLE_STRENGTHS = [200, 400, 600, 800, 1000];

/** Common use of each pole length (shown as a hint under the pit form). */
export const PIT_POLE_LENGTH_USES: Record<number, string> = {
  8: 'برخی شبکه‌های خاص و پایه‌های چوبی',
  9: 'شبکه فشار ضعیف و برخی کاربردهای روشنایی',
  10: 'برخی کاربردهای خاص',
  11: 'کاربردهای خاص و سفارشی',
  12: 'شبکه فشار متوسط و ضعیف',
  13: 'برخی پایه‌های بتنی گرد',
  14: 'شبکه‌های خاص و پایه‌های پرتیک',
  15: 'شبکه‌های سنگین‌تر، عبور از موانع و ارتفاع بیشتر',
  16: 'کاربردهای خاص',
  18: 'پایه‌های بلند و سازه‌های ویژه',
};

export type PitSettings = {
  /** Soil swell factor applied to the excavated volume. */
  soilSwell: number;
  /** Material waste, as a fraction (0.05 = 5%). */
  materialWaste: number;
  /** Cement per m³ of mortar, kg. */
  cementPerMortarM3: number;
  /** Sand per m³ of mortar, m³. */
  sandPerMortarM3: number;
  /** Minimum stone layer height as a fraction of pit depth (0.5 = 50%). */
  minStoneRatio: number;
  /** Minimum mortar height above the pit, m. */
  minMortarHeight: number;
};

export const DEFAULT_PIT_SETTINGS: PitSettings = {
  soilSwell: 1.25,
  materialWaste: 0.05,
  cementPerMortarM3: 400,
  sandPerMortarM3: 1,
  minStoneRatio: 0.5,
  minMortarHeight: 0.3,
};

export type PitInput = {
  name: string;
  /** Pole length, m. */
  poleLength: number;
  /** Pole strength, daN. */
  poleStrength: number;
  /** Embedment depth of the pole, m. */
  embedDepth: number;
  /** Bed thickness under the pole, m. */
  bedDepth: number;
  shape: PitShape;
  /** Width (rectangular) or diameter (cylindrical), m. */
  width: number;
  /** Length, m (rectangular pits only). */
  length: number;
  /** Number of identical pits. */
  count: number;
  /** Measured diameter at height h1, m. */
  diameter1: number;
  /** Height of the first measurement from the pole bottom, m. */
  height1: number;
  /** Measured diameter at height h2, m. */
  diameter2: number;
  /** Height of the second measurement from the pole bottom, m. */
  height2: number;
  /** Stone layer height as a fraction of pit depth (0.6 = 60%). */
  stoneRatio: number;
};

export type PitResult = {
  /** Pit depth: embedment + bed, m. */
  depth: number;
  /** Pole taper (diameter change per metre). */
  taper: number;
  /** Half-taper, as used by the simulator (tan α). */
  tan: number;
  /** Taper angle, degrees. */
  angle: number;
  /** Pole diameter at the pit bottom, m. */
  bottomDiameter: number;
  /** Pole diameter at ground level, m. */
  groundDiameter: number;
  /** Pit footprint area, m². */
  area: number;
  /** Stone layer height, m. */
  stoneHeight: number;
  /** Excavation volume, m³. */
  excavation: number;
  /** Pole volume inside the pit, m³. */
  poleVolume: number;
  /** Pole volume inside the stone layer, m³. */
  poleInStone: number;
  /** Pole volume inside the mortar layer, m³. */
  poleInMortar: number;
  /** Stone layer volume, m³. */
  stoneVolume: number;
  /** Mortar layer volume, m³. */
  mortarVolume: number;
  /** Extra stone compared with a cylinder of the bottom diameter, m³. */
  stoneTaperExtra: number;
  /** Extra mortar compared with a cylinder of the bottom diameter, m³. */
  mortarTaperExtra: number;
  /** Excavated (loose) soil volume, m³. */
  looseSoil: number;
  /** Stone volume including waste, m³. */
  stoneWithWaste: number;
  /** Mortar volume including waste, m³. */
  mortarWithWaste: number;
  /** Cement needed for the mortar, kg. */
  cement: number;
  /** Sand needed for the mortar, m³. */
  sand: number;
  /** Clear gap between the pole and the pit wall, m. */
  gap: number;
  /** Gap and embedment look reasonable for this pole. */
  fits: boolean;
  /** Mortar layer height, m. */
  mortarHeight: number;
  /** Stone layer meets the minimum ratio. */
  stoneStandard: boolean;
  /** Mortar layer meets the minimum height. */
  mortarStandard: boolean;
  /** Both standard checks pass. */
  standard: boolean;
};

export type PitSummaryRow = {
  pit: PitInput;
  result: PitResult;
};

export type PitTotals = {
  rows: PitSummaryRow[];
  count: number;
  excavation: number;
  poleVolume: number;
  stoneVolume: number;
  mortarVolume: number;
  taperExtra: number;
  looseSoil: number;
  stoneWithWaste: number;
  mortarWithWaste: number;
  cement: number;
  sand: number;
  /** 50 kg cement bags, rounded up. */
  cementBags: number;
  allStandard: boolean;
};

/** Estimated diameter at a given height for a pole of this length/strength. */
export function defaultPoleDiameters(poleLength: number, poleStrength: number) {
  const topDiameter = 0.15 + 0.00005 * poleStrength;

  return {
    diameter1: Number((topDiameter + 0.015 * poleLength).toFixed(3)),
    height1: 0,
    diameter2: Number(topDiameter.toFixed(3)),
    height2: poleLength,
  };
}

export function createPit(
  poleLength = 12,
  poleStrength = 400,
  overrides: Partial<Pick<PitInput, 'name' | 'count' | 'width' | 'length'>> = {}
): PitInput {
  return {
    name: 'چالهٔ جدید',
    poleLength,
    poleStrength,
    embedDepth: Number((0.1 * poleLength + 0.6).toFixed(2)),
    bedDepth: 0.1,
    shape: 'rect',
    width: 1,
    length: 1,
    count: 1,
    stoneRatio: 0.6,
    ...defaultPoleDiameters(poleLength, poleStrength),
    ...overrides,
  };
}

export const DEFAULT_PITS: PitInput[] = [
  createPit(9, 200, { name: 'پایه فشار ضعیف', count: 10, width: 0.8, length: 0.8 }),
  createPit(12, 400, { name: 'پایه فشار متوسط', count: 5 }),
  createPit(12, 600, { name: 'پایه زاویه', count: 2, width: 1.2, length: 1.2 }),
];

/** Frustum volume from two diameters and a height. */
function frustumVolume(diameter1: number, diameter2: number, height: number): number {
  return (Math.PI / 12) * height * (diameter1 * diameter1 + diameter1 * diameter2 + diameter2 * diameter2);
}

export function calculatePit(pit: PitInput, settings: PitSettings): PitResult {
  if (!(pit.width > 0) || !(pit.length > 0)) {
    throw new Error('ابعاد چاله باید بزرگ‌تر از صفر باشند.');
  }
  if (!(pit.poleLength > 0) || !(pit.poleStrength > 0)) {
    throw new Error('طول و قدرت کشش پایه باید بزرگ‌تر از صفر باشند.');
  }

  const depth = pit.embedDepth + pit.bedDepth;
  const taper =
    pit.height2 !== pit.height1
      ? (pit.diameter1 - pit.diameter2) / (pit.height2 - pit.height1)
      : 0;

  const diameterAt = (height: number) =>
    Math.max(0.05, pit.diameter1 - taper * (height - pit.height1));

  const area = pit.shape === 'circ' ? (Math.PI * pit.width * pit.width) / 4 : pit.width * pit.length;

  // Pole volume between two heights, clamped to the pit depth and bed.
  const poleVolumeBetween = (from: number, to: number) => {
    const start = Math.max(from, pit.bedDepth);
    const end = Math.min(to, depth);

    if (end <= start) return 0;

    return frustumVolume(diameterAt(start - pit.bedDepth), diameterAt(end - pit.bedDepth), end - start);
  };

  // Cylinder of the bottom diameter between two heights, same clamping.
  const cylinderVolumeBetween = (from: number, to: number, diameter: number) => {
    const start = Math.max(from, pit.bedDepth);
    const end = Math.min(to, depth);

    if (end <= start) return 0;

    return (Math.PI / 4) * diameter * diameter * (end - start);
  };

  const stoneHeight = pit.stoneRatio * depth;
  const bottomDiameter = diameterAt(0);
  const groundDiameter = diameterAt(pit.embedDepth);

  const excavation = area * depth;
  const poleVolume = poleVolumeBetween(0, depth);
  const poleInStone = poleVolumeBetween(0, stoneHeight);
  const poleInMortar = poleVolumeBetween(stoneHeight, depth);

  const stoneVolume = area * stoneHeight - poleInStone;
  const mortarVolume = area * (depth - stoneHeight) - poleInMortar;

  const stoneTaperExtra = cylinderVolumeBetween(0, stoneHeight, bottomDiameter) - poleInStone;
  const mortarTaperExtra =
    cylinderVolumeBetween(stoneHeight, depth, bottomDiameter) - poleInMortar;

  const mortarWithWaste = mortarVolume * (1 + settings.materialWaste);
  const narrowSide = pit.shape === 'circ' ? pit.width : Math.min(pit.width, pit.length);
  const gap = (narrowSide - bottomDiameter) / 2;

  const stoneStandard = stoneHeight >= settings.minStoneRatio * depth - 1e-9;
  const mortarHeight = depth - stoneHeight;
  const mortarStandard = mortarHeight >= settings.minMortarHeight - 1e-9;

  return {
    depth,
    taper,
    tan: taper / 2,
    angle: (Math.atan(taper / 2) * 180) / Math.PI,
    bottomDiameter,
    groundDiameter,
    area,
    stoneHeight,
    excavation,
    poleVolume,
    poleInStone,
    poleInMortar,
    stoneVolume,
    mortarVolume,
    stoneTaperExtra,
    mortarTaperExtra,
    looseSoil: excavation * settings.soilSwell,
    stoneWithWaste: stoneVolume * (1 + settings.materialWaste),
    mortarWithWaste,
    cement: mortarWithWaste * settings.cementPerMortarM3,
    sand: mortarWithWaste * settings.sandPerMortarM3,
    gap,
    fits: gap >= 0.1 && pit.embedDepth < pit.poleLength * 0.5,
    mortarHeight,
    stoneStandard,
    mortarStandard,
    standard: stoneStandard && mortarStandard,
  };
}

/** Per-pit quantities multiplied by each pit's count, plus the grand total. */
export function summarizePits(pits: PitInput[], settings: PitSettings): PitTotals {
  const rows = pits.map((pit) => ({ pit, result: calculatePit(pit, settings) }));

  const totals = rows.reduce(
    (accumulator, { pit, result }) => ({
      count: accumulator.count + pit.count,
      excavation: accumulator.excavation + result.excavation * pit.count,
      poleVolume: accumulator.poleVolume + result.poleVolume * pit.count,
      stoneVolume: accumulator.stoneVolume + result.stoneVolume * pit.count,
      mortarVolume: accumulator.mortarVolume + result.mortarVolume * pit.count,
      taperExtra:
        accumulator.taperExtra + (result.stoneTaperExtra + result.mortarTaperExtra) * pit.count,
      looseSoil: accumulator.looseSoil + result.looseSoil * pit.count,
      stoneWithWaste: accumulator.stoneWithWaste + result.stoneWithWaste * pit.count,
      mortarWithWaste: accumulator.mortarWithWaste + result.mortarWithWaste * pit.count,
      cement: accumulator.cement + result.cement * pit.count,
      sand: accumulator.sand + result.sand * pit.count,
    }),
    {
      count: 0,
      excavation: 0,
      poleVolume: 0,
      stoneVolume: 0,
      mortarVolume: 0,
      taperExtra: 0,
      looseSoil: 0,
      stoneWithWaste: 0,
      mortarWithWaste: 0,
      cement: 0,
      sand: 0,
    }
  );

  return {
    rows,
    ...totals,
    cementBags: Math.ceil(totals.cement / 50),
    allStandard: rows.every(({ result }) => result.standard),
  };
}

/**
 * Excel export of one pit study: the settings used, one row per pit with the
 * quantities of a single pit, then the totals already multiplied by each
 * pit's count. Same numbers as the on-screen report and the PDF.
 */
export function buildPitCsv(
  totals: PitTotals,
  settings: PitSettings,
  meta: { title: string; generatedAt?: Date }
): string {
  return buildCsvDocument(
    meta.title,
    [
      {
        heading: 'تنظیمات کلی',
        columns: ['معیار', 'مقدار'],
        rows: [
          ['ضریب تورم خاک', csvNumber(settings.soilSwell, 4)],
          ['اتلاف مصالح (%)', csvNumber(settings.materialWaste * 100, 4)],
          ['سیمان هر متر مکعب ملات (kg)', csvNumber(settings.cementPerMortarM3, 4)],
          ['ماسه هر متر مکعب ملات (m³)', csvNumber(settings.sandPerMortarM3, 4)],
          ['حداقل سنگ لاشه (% عمق چاله)', csvNumber(settings.minStoneRatio * 100, 4)],
          ['حداقل ملات بالای چاله (m)', csvNumber(settings.minMortarHeight, 4)],
        ],
      },
      {
        heading: 'چاله‌ها (مقادیر هر چاله، بدون ضرب در تعداد)',
        columns: [
          'چاله',
          'پایه',
          'تعداد',
          'شکل',
          'عرض/قطر (m)',
          'طول (m)',
          'عمق نصب (m)',
          'بستر (m)',
          'عمق چاله (m)',
          'حجم کندن (m³)',
          'حجم پایه (m³)',
          'سنگ لاشه (m³)',
          'ملات (m³)',
          'سیمان (kg)',
          'ماسه (m³)',
          'وضعیت',
        ],
        rows: totals.rows.map(({ pit, result }) => [
          pit.name,
          `${csvNumber(pit.poleLength, 2)} m / ${csvNumber(pit.poleStrength, 0)} daN`,
          csvNumber(pit.count, 0),
          pit.shape === 'circ' ? 'دایره' : 'مستطیل',
          csvNumber(pit.width, 4),
          pit.shape === 'circ' ? '' : csvNumber(pit.length, 4),
          csvNumber(pit.embedDepth, 4),
          csvNumber(pit.bedDepth, 4),
          csvNumber(result.depth, 4),
          csvNumber(result.excavation, 6),
          csvNumber(result.poleVolume, 6),
          csvNumber(result.stoneVolume, 6),
          csvNumber(result.mortarVolume, 6),
          csvNumber(result.cement, 4),
          csvNumber(result.sand, 6),
          result.standard ? 'استاندارد' : 'غیراستاندارد',
        ]),
      },
      {
        heading: 'جمع کل (ضرب در تعداد هر چاله)',
        columns: ['معیار', 'مقدار', 'واحد'],
        rows: [
          ['تعداد کل چاله', csvNumber(totals.count, 0), 'چاله'],
          ['حجم کندن', csvNumber(totals.excavation, 6), 'm³'],
          ['حجم پایه', csvNumber(totals.poleVolume, 6), 'm³'],
          ['سنگ لاشه', csvNumber(totals.stoneVolume, 6), 'm³'],
          ['ملات', csvNumber(totals.mortarVolume, 6), 'm³'],
          ['اختلاف شیب', csvNumber(totals.taperExtra, 6), 'm³'],
          ['خاک تورم‌یافته', csvNumber(totals.looseSoil, 6), 'm³'],
          ['سنگ لاشه با اتلاف', csvNumber(totals.stoneWithWaste, 6), 'm³'],
          ['ملات با اتلاف', csvNumber(totals.mortarWithWaste, 6), 'm³'],
          ['سیمان', csvNumber(totals.cement, 4), 'kg'],
          ['ماسه', csvNumber(totals.sand, 6), 'm³'],
          ['کیسهٔ ۵۰ کیلویی', csvNumber(totals.cementBags, 0), 'کیسه'],
          ['وضعیت استاندارد', totals.allStandard ? 'همه استاندارد' : 'دارای غیراستاندارد', '—'],
        ],
      },
    ],
    meta.generatedAt
  );
}