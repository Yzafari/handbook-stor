import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDER_LIMITATIONS,
  analyzeFeeder,
  buildFeederCsv,
} from '../src/features/technical-tools/services/feeder.service.ts';
import {
  DEFAULT_PITS,
  DEFAULT_PIT_SETTINGS,
  buildPitCsv,
  summarizePits,
} from '../src/features/technical-tools/services/pit-volume.service.ts';
import {
  UTILIZATION_LABELS,
  buildPoleMechanicalCsv,
  calculatePoleMechanics,
  classifyClearance,
  classifySpan,
  classifyUtilization,
  findMaxSpan,
} from '../src/features/technical-tools/services/pole-mechanical.service.ts';
import {
  SAG_TABLE_TEMPERATURES,
  SAG_TENSION_NOTES,
  buildSagTensionCsv,
  calculateSagTension,
} from '../src/features/technical-tools/services/sag-tension.service.ts';
import { csvNumber } from '../src/features/technical-tools/utils/csv.ts';

const STAMP = new Date('2026-12-01T10:00:00Z');

const FEEDER_INPUT = {
  sourceVoltageKV: 20,
  sections: Array.from({ length: 4 }, () => ({ lengthKm: 1.5, rOhmPerKm: 0.32, xOhmPerKm: 0.35 })),
  loads: [
    { node: 1, pKW: 500, qKvar: 164.34 },
    { node: 2, pKW: 700, qKvar: 297.96 },
    { node: 3, pKW: 600, qKvar: 290.59 },
    { node: 4, pKW: 400, qKvar: 131.47 },
  ],
};

const POLE_INPUT = {
  network: 'LV',
  conductorKey: 'lv1',
  poleKey: 'p1',
  poleType: 'susp',
  span: 40,
  windSpeed: 25,
  temperature: 15,
  lineAngle: 0,
};

test('the feeder Excel export carries every section and the summary', () => {
  const result = analyzeFeeder(FEEDER_INPUT);
  const csv = buildFeederCsv(result, { title: 'گزارش تحلیل فیدر توزیع', generatedAt: STAMP });

  assert.ok(csv.startsWith('\uFEFF'), 'the BOM keeps Persian text readable in Excel');
  assert.ok(csv.endsWith('\r\n'));

  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFگزارش تحلیل فیدر توزیع');
  assert.equal(lines[1], 'تاریخ,2026-12-01');

  assert.ok(lines.includes('ورودی‌ها و جمع‌بندی'));
  assert.ok(lines.includes('معیار,مقدار,واحد'));
  assert.ok(lines.includes(`افت ولتاژ انتهای فیدر,${csvNumber(result.endDropPercent, 4)},%`));
  assert.ok(lines.includes(`تلفات اهمی خطوط,${csvNumber(result.totalLossKW, 6)},kW`));

  assert.ok(lines.includes('قطعات خط'));
  const headerIndex = lines.indexOf(
    'قطعه,از (km),تا (km),توان پشت قطعه (kW),توان راکتیو پشت (kvar),جریان (A),ولتاژ ابتدا (kV),ولتاژ انتها (kV),افت تا این گره (%),تلفات (kW)'
  );
  assert.ok(headerIndex > 0, 'the section table has a header row');

  const section = result.sectionResults[1];
  assert.equal(
    lines[headerIndex + 2],
    [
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
    ].join(',')
  );

  // Every model limitation is listed, so the spreadsheet carries the caveats.
  for (const limitation of FEEDER_LIMITATIONS) {
    assert.ok(csv.includes(limitation), `missing limitation: ${limitation}`);
  }

  // A comma inside an observation must stay in one cell.
  const withComma = {
    ...result,
    observations: [
      { level: 'info', title: 'آزمون', text: 'متن با کاما, و ادامهٔ آن' },
    ],
  };
  const quoted = buildFeederCsv(withComma, { title: 'الف', generatedAt: STAMP });
  assert.ok(
    quoted.includes(',"متن با کاما, و ادامهٔ آن"'),
    'the observation text is quoted as a single cell'
  );
});

test('the pit Excel export lists each pit then the counted totals', () => {
  const pits = [
    ...DEFAULT_PITS,
    { ...DEFAULT_PITS[0], name: 'چالهٔ آزمایشی, با کاما', count: 3 },
  ];
  const totals = summarizePits(pits, DEFAULT_PIT_SETTINGS);
  const csv = buildPitCsv(totals, DEFAULT_PIT_SETTINGS, {
    title: 'گزارش حجم چاله',
    generatedAt: STAMP,
  });

  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFگزارش حجم چاله');
  assert.ok(lines.includes('تنظیمات کلی'));
  assert.ok(lines.includes(`ضریب تورم خاک,${csvNumber(DEFAULT_PIT_SETTINGS.soilSwell, 4)}`));

  assert.ok(lines.includes('چاله‌ها (مقادیر هر چاله، بدون ضرب در تعداد)'));

  const first = totals.rows[0];
  assert.ok(
    lines.includes(
      [
        first.pit.name,
        `${csvNumber(first.pit.poleLength, 2)} m / ${csvNumber(first.pit.poleStrength, 0)} daN`,
        csvNumber(first.pit.count, 0),
        'مستطیل',
        csvNumber(first.pit.width, 4),
        csvNumber(first.pit.length, 4),
        csvNumber(first.pit.embedDepth, 4),
        csvNumber(first.pit.bedDepth, 4),
        csvNumber(first.result.depth, 4),
        csvNumber(first.result.excavation, 6),
        csvNumber(first.result.poleVolume, 6),
        csvNumber(first.result.stoneVolume, 6),
        csvNumber(first.result.mortarVolume, 6),
        csvNumber(first.result.cement, 4),
        csvNumber(first.result.sand, 6),
        'استاندارد',
      ].join(',')
    ),
    'the first pit row carries the same numbers as the calculator'
  );

  // The name with an ASCII comma is quoted, so the row keeps its column count.
  assert.ok(csv.includes('"چالهٔ آزمایشی, با کاما"'));

  assert.ok(lines.includes('جمع کل (ضرب در تعداد هر چاله)'));
  assert.ok(lines.includes(`تعداد کل چاله,${csvNumber(totals.count, 0)},چاله`));
  assert.ok(lines.includes(`حجم کندن,${csvNumber(totals.excavation, 6)},m³`));
  assert.ok(lines.includes(`سیمان,${csvNumber(totals.cement, 4)},kg`));
  assert.ok(lines.includes(`کیسهٔ ۵۰ کیلویی,${csvNumber(totals.cementBags, 0)},کیسه`));
  assert.equal(totals.count, DEFAULT_PITS.reduce((sum, pit) => sum + pit.count, 0) + 3);
});

test('the pole Excel export carries the seven standard rows', () => {
  const result = calculatePoleMechanics(POLE_INPUT);
  const maxSpan = findMaxSpan(POLE_INPUT);
  const csv = buildPoleMechanicalCsv(POLE_INPUT, result, maxSpan, {
    title: 'گزارش بررسی مکانیکی پایه‌های شبکه',
    generatedAt: STAMP,
  });

  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFگزارش بررسی مکانیکی پایه‌های شبکه');
  assert.ok(lines.includes('ورودی‌ها'));
  assert.ok(lines.includes(`هادی,${result.conductor.name}`));
  assert.ok(lines.includes(`طول اسپن (m),${csvNumber(POLE_INPUT.span, 2)}`));

  assert.ok(lines.includes('ردیف‌های ۴۶ تا ۵۲'));
  assert.ok(
    lines.includes(
      `۴۶,کشش هادی,${csvNumber(result.tension, 2)},daN,${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]}`
    )
  );
  assert.ok(
    lines.includes(
      `۴۷,فلش (Sag),${csvNumber(result.sag, 4)},m,${UTILIZATION_LABELS[classifyClearance(result.clearance, result.minClearance)]}`
    )
  );
  assert.ok(
    lines.includes(
      `۴۸,حداکثر فاصله پایه‌ها,${maxSpan >= 300 ? 'بیش از ۳۰۰' : csvNumber(maxSpan, 0)},m,${UTILIZATION_LABELS[classifySpan(POLE_INPUT.span, maxSpan)]}`
    )
  );
  assert.ok(
    lines.includes(
      `۵۲,تنش هادی,${csvNumber(result.stress, 4)},daN/mm²,${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]}`
    )
  );

  assert.ok(lines.includes('ریز محاسبه'));
  assert.ok(lines.includes(`کشش مبنا (EDS، ۲۰٪ در ۱۵°C),${csvNumber(result.baseTension, 2)},daN`));
  assert.ok(lines.includes(`ظرفیت پایه,${csvNumber(result.pole.strength, 0)},daN`));
});

test('the sag and tension Excel export carries the result and the temperature table', () => {
  const result = calculateSagTension({
    conductorKey: 'lv1',
    spanM: 160,
    temperatureC: 40,
    windSpeedMs: 0,
    edsPercent: 20,
  });
  const csv = buildSagTensionCsv(result, {
    title: 'گزارش فلش و کشش هادی',
    generatedAt: STAMP,
  });

  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFگزارش فلش و کشش هادی');
  assert.ok(lines.includes('ورودی‌ها'));
  assert.ok(lines.includes(`هادی,${result.conductor.name}`));
  assert.ok(lines.includes(`طول اسپن,${csvNumber(result.spanM, 2)} m`));

  assert.ok(lines.includes('نتیجه'));
  assert.ok(lines.includes(`کشش هادی,${csvNumber(result.tensionDaN, 2)},daN`));
  assert.ok(lines.includes(`فلش,${csvNumber(result.sagM, 4)},m`));
  assert.ok(lines.includes(`تنش هادی,${csvNumber(result.stressDaNPerMm2, 4)},daN/mm²`));

  // Every row of the on-screen sag table reaches the spreadsheet.
  const headerIndex = lines.indexOf('دما (°C),کشش (daN),فلش (m)');
  assert.ok(headerIndex > 0, 'the sag table has a header row');
  assert.equal(result.sagTable.length, SAG_TABLE_TEMPERATURES.length);
  result.sagTable.forEach((row, index) => {
    assert.equal(
      lines[headerIndex + 1 + index],
      [csvNumber(row.temperatureC, 0), csvNumber(row.tensionDaN, 2), csvNumber(row.sagM, 4)].join(',')
    );
  });

  for (const note of SAG_TENSION_NOTES) {
    assert.ok(csv.includes(note), `missing limitation: ${note}`);
  }
});
