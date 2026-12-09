/**
 * Balanced three-phase radial feeder screening model.
 *
 * Port of the GridHand Feeder Analyzer (v0.1.0) reference implementation:
 * each section ends at node i+1, a section carries every load at nodes
 * i+1..N, and the section current is recomputed with the local sending
 * voltage until the node voltages settle. Numbers must stay identical to the
 * reference; change a formula only together with its tests.
 */

import { buildCsvDocument, csvNumber } from '../utils/csv.ts';

const SQRT3 = Math.sqrt(3);

export const FEEDER_FORMULA_VERSION = '0.1.0';

export type FeederSection = {
  lengthKm: number;
  rOhmPerKm: number;
  xOhmPerKm: number;
};

export type FeederLoad = {
  node: number;
  pKW: number;
  qKvar: number;
};

export type FeederInput = {
  sourceVoltageKV: number;
  sections: FeederSection[];
  loads: FeederLoad[];
  maxIterations?: number;
  tolerance?: number;
  voltageDropWarningPercent?: number;
};

export type FeederSectionResult = {
  section: number;
  fromKm: number;
  toKm: number;
  lengthKm: number;
  downstreamPKW: number;
  downstreamQKvar: number;
  currentA: number;
  sendingVoltageKV: number;
  receivingVoltageKV: number;
  voltageDropKV: number;
  voltageDropPercentFromSource: number;
  copperLossKW: number;
};

export type FeederObservationLevel = 'info' | 'warn' | 'review' | 'caution';

export type FeederObservation = {
  level: FeederObservationLevel;
  title: string;
  text: string;
};

export type FeederResult = {
  converged: boolean;
  iterations: number;
  totalLengthKm: number;
  totalPKW: number;
  totalQKvar: number;
  totalLossKW: number;
  sourceVoltageKV: number;
  endVoltageKV: number;
  endDropPercent: number;
  nodeVoltagesKV: number[];
  sectionResults: FeederSectionResult[];
  voltagePoints: { distanceKm: number; voltageKV: number; node: number }[];
  currentPoints: { fromKm: number; toKm: number; currentA: number; section: number }[];
  observations: FeederObservation[];
};

const DEFAULT_MAX_ITERATIONS = 100;
const DEFAULT_TOLERANCE = 1e-8;
const DEFAULT_DROP_WARNING_PERCENT = 5;

function finiteNumber(value: number, name: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${name} باید عددی معتبر باشد.`);
  return parsed;
}

function positiveNumber(value: number, name: string): number {
  const parsed = finiteNumber(value, name);
  if (parsed <= 0) throw new Error(`${name} باید بزرگ‌تر از صفر باشد.`);
  return parsed;
}

function validateInput(input: FeederInput): void {
  positiveNumber(input.sourceVoltageKV, 'ولتاژ ابتدای فیدر');

  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    throw new Error('حداقل یک قطعه خط لازم است.');
  }
  if (!Array.isArray(input.loads)) throw new Error('فهرست بارها معتبر نیست.');

  input.sections.forEach((section, index) => {
    positiveNumber(section.lengthKm, `طول قطعه ${index + 1}`);
    positiveNumber(section.rOhmPerKm, `مقاومت قطعه ${index + 1}`);
    if (section.xOhmPerKm === undefined) {
      throw new Error(`راکتانس قطعه ${index + 1} وارد نشده است.`);
    }
    const reactance = finiteNumber(section.xOhmPerKm, `راکتانس قطعه ${index + 1}`);
    if (reactance < 0) throw new Error(`راکتانس قطعه ${index + 1} نمی‌تواند منفی باشد.`);
  });

  input.loads.forEach((load, index) => {
    const node = finiteNumber(load.node, `گره بار ${index + 1}`);
    if (!Number.isInteger(node) || node < 1 || node > input.sections.length) {
      throw new Error(`گره بار ${index + 1} باید عددی صحیح بین ۱ و ${input.sections.length} باشد.`);
    }
    finiteNumber(load.pKW, `توان اکتیو بار ${index + 1}`);
    finiteNumber(load.qKvar, `توان راکتیو بار ${index + 1}`);
    if (load.pKW < 0) throw new Error(`توان اکتیو بار ${index + 1} نمی‌تواند منفی باشد.`);
  });

  if (input.maxIterations !== undefined) positiveNumber(input.maxIterations, 'حداکثر تکرار');
  if (input.tolerance !== undefined) positiveNumber(input.tolerance, 'دقت همگرایی');
}

function sumDownstreamLoads(
  loads: FeederLoad[],
  fromNode: number,
  totalNodes: number
): { pKW: number; qKvar: number } {
  let p = 0;
  let q = 0;
  for (const load of loads) {
    if (Number(load.node) >= fromNode && Number(load.node) <= totalNodes) {
      p += Number(load.pKW);
      q += Number(load.qKvar);
    }
  }
  return { pKW: p, qKvar: q };
}

function buildObservations(data: {
  input: FeederInput;
  endDropPercent: number;
  totalPKW: number;
  totalQKvar: number;
  sectionResults: FeederSectionResult[];
}): FeederObservation[] {
  const notes: FeederObservation[] = [];
  const qRatio = data.totalPKW === 0 ? 0 : Math.abs(data.totalQKvar) / data.totalPKW;
  const warningPercent = data.input.voltageDropWarningPercent ?? DEFAULT_DROP_WARNING_PERCENT;

  notes.push({
    level: 'info',
    title: 'دامنه مدل',
    text: 'نتایج مربوط به مدل ساده فیدر شعاعی سه‌فاز متعادل است؛ پیش از تصمیم اجرایی باید با داده میدانی و روش پخش بار معتبر کنترل شود.',
  });

  notes.push({
    level: data.endDropPercent > warningPercent ? 'warn' : 'info',
    title: 'افت ولتاژ انتهای فیدر',
    text: `افت ولتاژ محاسبه‌شده در انتهای فیدر ${data.endDropPercent.toFixed(3)} درصد است. قضاوت درباره مجاز بودن آن باید بر اساس ضوابط شرکت توزیع و سطح ولتاژ مربوط انجام شود.`,
  });

  if (qRatio > 0.4 && data.totalPKW > 0) {
    notes.push({
      level: 'review',
      title: 'توان راکتیو قابل توجه',
      text: 'نسبت قدرمطلق Q به P نسبتاً زیاد است. اصلاح ضریب توان و بررسی بانک خازنی می‌تواند یکی از گزینه‌های مطالعاتی باشد؛ ظرفیت و محل نصب باید با پخش بار و بررسی کم‌باری، اضافه‌ولتاژ و هارمونیک تعیین شود.',
    });
  } else {
    notes.push({
      level: 'info',
      title: 'توان راکتیو',
      text: 'از روی نسبت کل Q به P به‌تنهایی نمی‌توان نیاز یا عدم نیاز به خازن را قطعی اعلام کرد. پروفیل بار، ولتاژ نقاط، ضریب توان و شرایط کم‌باری نیز باید بررسی شوند.',
    });
  }

  const maxCurrent = Math.max(...data.sectionResults.map((section) => section.currentA));
  const maxSection = data.sectionResults.find((section) => section.currentA === maxCurrent);
  notes.push({
    level: 'info',
    title: 'بیشترین جریان',
    text: `بیشترین جریان مدل‌شده ${maxCurrent.toFixed(2)} آمپر در قطعه ${maxSection?.section ?? 1} است. برای تشخیص اضافه‌بار، ظرفیت مجاز هادی با توجه به نوع نصب، دمای محیط، آرایش و شرایط بهره‌برداری لازم است.`,
  });

  notes.push({
    level: 'caution',
    title: 'بررسی اتوبوستر',
    text: 'اگر افت ولتاژ نامطلوب باشد ولی Q شبکه زیاد نباشد، اتوبوستر یا رگولاتور ولتاژ می‌تواند گزینه مطالعاتی باشد؛ اما پیش از پیشنهاد آن باید پروفیل بار، تغییرات زمانی ولتاژ، محل نصب، تنظیمات حفاظتی و اثر آن بر ولتاژ بالادست بررسی شود.',
  });

  return notes;
}

export function analyzeFeeder(input: FeederInput): FeederResult {
  validateInput(input);

  const { sections, loads } = input;
  const nodeCount = sections.length;
  const sourceKV = Number(input.sourceVoltageKV);
  const maxIterations = Math.floor(Number(input.maxIterations || DEFAULT_MAX_ITERATIONS));
  const tolerance = Number(input.tolerance || DEFAULT_TOLERANCE);

  const downstream = sections.map((_, index) => sumDownstreamLoads(loads, index + 1, nodeCount));

  let nodeVoltages = Array<number>(nodeCount + 1).fill(sourceKV);
  const sectionCurrents = Array<number>(nodeCount).fill(0);
  let converged = false;
  let iterations = 0;

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    iterations = iteration;
    let maxVoltageChange = 0;
    const nextVoltages: number[] = [sourceKV];

    for (let index = 0; index < nodeCount; index++) {
      const section = sections[index];
      const p = downstream[index].pKW;
      const q = downstream[index].qKvar;
      const sendingKV = nextVoltages[index];

      if (sendingKV <= 0) throw new Error('ولتاژ محاسبه‌شده غیرمثبت شد.');

      // Three-phase line current at the local line-to-line voltage.
      const sKVA = Math.hypot(p, q);
      const currentA = sKVA / (SQRT3 * sendingKV);
      sectionCurrents[index] = currentA;

      const pf = sKVA === 0 ? 1 : p / sKVA;
      const sinPhi = sKVA === 0 ? 0 : q / sKVA;

      const dropKV =
        (SQRT3 * currentA * Number(section.lengthKm) *
          (Number(section.rOhmPerKm) * pf + Number(section.xOhmPerKm) * sinPhi)) /
        1000;

      const receivingKV = sendingKV - dropKV;
      if (receivingKV <= 0) throw new Error(`ولتاژ غیرمثبت در گره ${index + 1}.`);

      nextVoltages.push(receivingKV);
      maxVoltageChange = Math.max(maxVoltageChange, Math.abs(receivingKV - nodeVoltages[index + 1]));
    }

    nodeVoltages = nextVoltages;
    if (maxVoltageChange < tolerance) {
      converged = true;
      break;
    }
  }

  const sectionResults: FeederSectionResult[] = sections.map((section, index) => {
    const currentA = sectionCurrents[index];
    const rTotalOhm = Number(section.rOhmPerKm) * Number(section.lengthKm);
    // Three-phase copper loss: 3 * I_phase^2 * R_phase.
    const copperLossKW = (3 * currentA * currentA * rTotalOhm) / 1000;

    return {
      section: index + 1,
      fromKm: sections.slice(0, index).reduce((sum, item) => sum + Number(item.lengthKm), 0),
      toKm: sections.slice(0, index + 1).reduce((sum, item) => sum + Number(item.lengthKm), 0),
      lengthKm: Number(section.lengthKm),
      downstreamPKW: downstream[index].pKW,
      downstreamQKvar: downstream[index].qKvar,
      currentA,
      sendingVoltageKV: nodeVoltages[index],
      receivingVoltageKV: nodeVoltages[index + 1],
      voltageDropKV: nodeVoltages[index] - nodeVoltages[index + 1],
      voltageDropPercentFromSource: ((sourceKV - nodeVoltages[index + 1]) / sourceKV) * 100,
      copperLossKW,
    };
  });

  const totalLengthKm = sections.reduce((sum, section) => sum + Number(section.lengthKm), 0);
  const totalPKW = loads.reduce((sum, load) => sum + Number(load.pKW), 0);
  const totalQKvar = loads.reduce((sum, load) => sum + Number(load.qKvar), 0);
  const totalLossKW = sectionResults.reduce((sum, section) => sum + section.copperLossKW, 0);
  const endVoltageKV = nodeVoltages[nodeCount];
  const endDropPercent = ((sourceKV - endVoltageKV) / sourceKV) * 100;

  const voltagePoints = [{ distanceKm: 0, voltageKV: sourceKV, node: 0 }];
  let cumulativeDistance = 0;
  sections.forEach((section, index) => {
    cumulativeDistance += Number(section.lengthKm);
    voltagePoints.push({
      distanceKm: cumulativeDistance,
      voltageKV: nodeVoltages[index + 1],
      node: index + 1,
    });
  });

  // Current is constant within each section in this lumped-load model.
  const currentPoints = sectionResults.map((section) => ({
    fromKm: section.fromKm,
    toKm: section.toKm,
    currentA: section.currentA,
    section: section.section,
  }));

  return {
    converged,
    iterations,
    totalLengthKm,
    totalPKW,
    totalQKvar,
    totalLossKW,
    sourceVoltageKV: sourceKV,
    endVoltageKV,
    endDropPercent,
    nodeVoltagesKV: nodeVoltages,
    sectionResults,
    voltagePoints,
    currentPoints,
    observations: buildObservations({ input, endDropPercent, totalPKW, totalQKvar, sectionResults }),
  };
}

export type MvEstimateOptions = {
  measuredLVVoltageV: number;
  transformerHVVoltageKV: number;
  transformerLVVoltageV: number;
  measurementLocation: 'transformer-terminals' | 'remote-customer';
};

export type MvEstimateResult = {
  estimatedMVVoltageKV: number;
  accuracyWarning: string;
  validForMVBusMeasurement: boolean;
};

/**
 * Rough MV estimate from an LV reading and the transformer ratio. The result
 * is only valid when the LV reading came from the transformer secondary.
 */
export function estimateMvFromLv(options: MvEstimateOptions): MvEstimateResult {
  const lvKV = positiveNumber(options.measuredLVVoltageV, 'ولتاژ اندازه‌گیری‌شده فشار ضعیف') / 1000;
  const hvKV = positiveNumber(options.transformerHVVoltageKV, 'ولتاژ نامی فشار متوسط ترانس');
  const lvRatedKV = positiveNumber(options.transformerLVVoltageV, 'ولتاژ نامی فشار ضعیف ترانس') / 1000;
  const atTransformer = options.measurementLocation === 'transformer-terminals';

  return {
    estimatedMVVoltageKV: (lvKV * hvKV) / lvRatedKV,
    accuracyWarning: atTransformer
      ? 'تخمین نسبت تبدیل با فرض اندازه‌گیری در ترمینال ثانویه ترانس؛ افت و امپدانس ترانس و خطاهای اندازه‌گیری لحاظ نشده‌اند.'
      : 'اگر ولتاژ در محل مشترک دور از ترانس اندازه‌گیری شده باشد، افت شبکه فشار ضعیف در مقدار اندازه‌گیری‌شده وجود دارد؛ این مقدار مستقیماً ولتاژ فشار متوسط ترانس را تعیین نمی‌کند.',
    validForMVBusMeasurement: atTransformer,
  };
}

export const FEEDER_SECTION_DEFAULTS: FeederSection = { lengthKm: 1.5, rOhmPerKm: 0.32, xOhmPerKm: 0.35 };

export const FEEDER_LIMITATIONS = [
  'فقط مسیر اصلی شعاعی مدل می‌شود؛ انشعاب‌های فرعی در نظر گرفته نمی‌شوند.',
  'تقریب سه‌فاز متعادل و حالت ماندگار است.',
  'بارها از نوع توان ثابت (PQ) فرض شده‌اند.',
  'امپدانس و تپ ترانس، تولید پراکنده، خازن‌گذاری و هارمونیک مدل نشده‌اند.',
  'افت ولتاژ تقریبی است و باید با یک ابزار پخش بار معتبر مقایسه شود.',
];

/**
 * Excel export of one feeder study: inputs and summary, every section with
 * its current/voltage/drop/loss, the engineering observations and the model
 * limits. Same numbers as the on-screen report.
 */
export function buildFeederCsv(
  result: FeederResult,
  meta: { title: string; generatedAt?: Date }
): string {
  return buildCsvDocument(
    meta.title,
    [
      {
        heading: 'ورودی‌ها و جمع‌بندی',
        columns: ['معیار', 'مقدار', 'واحد'],
        rows: [
          ['ولتاژ ابتدای فیدر', csvNumber(result.sourceVoltageKV, 4), 'kV'],
          ['طول کل مسیر', csvNumber(result.totalLengthKm, 4), 'km'],
          ['تعداد قطعات خط', csvNumber(result.sectionResults.length, 0), 'قطعه'],
          ['توان اکتیو کل', csvNumber(result.totalPKW, 4), 'kW'],
          ['توان راکتیو کل', csvNumber(result.totalQKvar, 4), 'kvar'],
          ['ولتاژ انتهای فیدر', csvNumber(result.endVoltageKV, 6), 'kV'],
          ['افت ولتاژ انتهای فیدر', csvNumber(result.endDropPercent, 4), '%'],
          ['تلفات اهمی خطوط', csvNumber(result.totalLossKW, 6), 'kW'],
          ['تعداد تکرار', csvNumber(result.iterations, 0), '—'],
          ['وضعیت همگرایی', result.converged ? 'همگرا' : 'بدون همگرایی', '—'],
        ],
      },
      {
        heading: 'قطعات خط',
        columns: [
          'قطعه',
          'از (km)',
          'تا (km)',
          'توان پشت قطعه (kW)',
          'توان راکتیو پشت (kvar)',
          'جریان (A)',
          'ولتاژ ابتدا (kV)',
          'ولتاژ انتها (kV)',
          'افت تا این گره (%)',
          'تلفات (kW)',
        ],
        rows: result.sectionResults.map((section) => [
          csvNumber(section.section, 0),
          csvNumber(section.fromKm, 4),
          csvNumber(section.toKm, 4),
          csvNumber(section.downstreamPKW, 4),
          csvNumber(section.downstreamQKvar, 4),
          csvNumber(section.currentA, 4),
          csvNumber(section.sendingVoltageKV, 6),
          csvNumber(section.receivingVoltageKV, 6),
          csvNumber(section.voltageDropPercentFromSource, 4),
          csvNumber(section.copperLossKW, 6),
        ]),
      },
      {
        heading: 'برداشت‌های مهندسی',
        columns: ['سطح', 'عنوان', 'متن'],
        rows: result.observations.map((observation) => [
          observation.level === 'warn'
            ? 'هشدار'
            : observation.level === 'caution'
              ? 'احتیاط'
              : observation.level === 'review'
                ? 'بررسی'
                : 'اطلاع',
          observation.title,
          observation.text,
        ]),
      },
      {
        heading: 'محدودیت‌های مدل',
        columns: ['مورد'],
        rows: FEEDER_LIMITATIONS.map((limitation) => [limitation]),
      },
    ],
    meta.generatedAt
  );
}
