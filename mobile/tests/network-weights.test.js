import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANGLES,
  FASTENERS,
  buildWeightsCsv,
  buildWeightsReportPayload,
  INSULATORS,
  STEEL_SECTIONS,
  calculateAngle,
  calculateFastener,
  calculateInsulator,
  calculateSquareWasher,
  calculateSteelMember,
  coatingRate,
  fastenerCatalogueCount,
  fastenerLengths,
  fastenerSizes,
  insulatorGroups,
  parseWeightLineItems,
  serializeWeightItems,
  summarizeWeights,
  summarizeWeightsByGroup,
} from '../src/features/technical-tools/services/network-weights.service.ts';

function close(actual, expected, tolerance = 1e-4, message = '') {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} expected ${expected}, got ${actual}`
  );
}

test('catalogue keeps every source row', () => {
  assert.equal(INSULATORS.length, 34);
  assert.equal(ANGLES.length, 12);
  assert.equal(STEEL_SECTIONS.length, 17);
  assert.equal(FASTENERS.length, 40);
  assert.equal(new Set(INSULATORS.map((item) => item.model)).size, 34);
  assert.equal(insulatorGroups().length, 7);
});

test('flat and round bar unit masses are evaluated numbers, not formula text', () => {
  const flat = STEEL_SECTIONS.find((item) => item.section === 'تسمه 50×5');
  const round = STEEL_SECTIONS.find((item) => item.section === 'میلگرد گرد Ø12');

  close(flat.kgPerM, 1.9625, 1e-9, 'flat 50x5 kg/m');
  close(round.kgPerM, 0.8878141, 1e-6, 'round bar 12 kg/m');
  assert.ok(STEEL_SECTIONS.every((item) => typeof item.kgPerM === 'number'));
});

test('insulator mass, dimensions and envelope volume match the source', () => {
  const result = calculateInsulator({ model: 'ANSI 55-2', quantity: 2 });

  assert.equal(result.group, 'مقره سوزنی چینی');
  close(result.unitMassKg, 0.7, 1e-9, 'unit mass');
  close(result.massKg, 1.4, 1e-9, 'two units');
  close(result.diameterCm, 9.525, 1e-9, 'diameter cm');
  close(result.heightCm, 8.255, 1e-9, 'height cm');
  close(result.volumeCm3, 1176.4323, 1e-4, 'volume');
  assert.match(result.volumeMeaning, /حجم محیطی/);
});

test('pound weights are converted and missing dimensions stay empty', () => {
  const composite = calculateInsulator({ model: 'Ensto SDI82.2M206' });
  close(composite.unitMassKg, 2.649, 1e-3, 'lb to kg');

  const noDimensions = calculateInsulator({ model: 'Ensto SDI31 (IEC)', quantity: 3 });
  assert.equal(noDimensions.volumeCm3, null);
  assert.equal(noDimensions.diameterCm, null);
  close(noDimensions.massKg, 13.785, 1e-9, 'three units');
});

test('unknown insulator model is rejected', () => {
  assert.throws(() => calculateInsulator({ model: 'ANSI 99-9' }), /موجود نیست/);
});

test('angle steel matches area, volume and galvanized mass', () => {
  const result = calculateAngle({ section: 'L 50×50×5', lengthM: 1, quantity: 1 });

  close(result.areaMm2, 480.2577, 1e-4, 'area');
  close(result.volumeCm3, 480.2577, 1e-4, 'volume');
  close(result.plainMassKg, 3.77, 1e-4, 'plain mass');
  close(result.galvanizedMassKg, 3.871, 1e-4, 'galvanized mass');
  close(result.unitMassKgPerM, 3.871, 1e-4, 'unit mass');

  const plain = calculateAngle({ section: 'L 50×50×5', lengthM: 1, quantity: 1, galvanize: false });
  close(plain.massKg, 3.77, 1e-4, 'uncoated mass');
});

test('channel, flat bar and round bar members follow the catalogue unit mass', () => {
  const channel = calculateSteelMember({ section: 'ناودانی UPN 100', lengthM: 2, quantity: 1 });
  close(channel.plainMassKg, 21.2, 1e-4, 'channel plain');
  close(channel.galvanizedMassKg, 21.688, 1e-4, 'channel galvanized');
  close(channel.volumeCm3, 2700.6369, 1e-3, 'channel volume');

  const flat = calculateSteelMember({ section: 'تسمه 50×5', lengthM: 1, quantity: 1 });
  close(flat.plainMassKg, 1.9625, 1e-4, 'flat plain');
  close(flat.galvanizedMassKg, 2.0181, 1e-4, 'flat galvanized');
  close(flat.volumeCm3, 250, 1e-4, 'flat volume');

  const round = calculateSteelMember({ section: 'میلگرد گرد Ø12', lengthM: 1, quantity: 1 });
  close(round.plainMassKg, 0.8878, 1e-4, 'round plain');
  close(round.massKg, 0.9108, 1e-4, 'round galvanized');
  close(round.volumeCm3, 113.0973, 1e-4, 'round volume');

  assert.throws(() => calculateSteelMember({ section: 'ناودانی UPN 999', lengthM: 1 }), /موجود نیست/);
});

test('fastener catalogue drives the available sizes and lengths', () => {
  assert.deepEqual(fastenerSizes('bolt'), ['M12', 'M16', 'M20', 'M24']);
  assert.deepEqual(fastenerLengths('bolt', 'M16'), [40, 50, 60, 70, 80, 100, 120, 150, 200]);
  assert.deepEqual(fastenerLengths('nut', 'M16'), []);
  assert.deepEqual(fastenerSizes('washer'), ['M12', 'M16', 'M20', 'M24']);
});

test('fastener catalogue count follows the selected kind and size', () => {
  assert.equal(fastenerCatalogueCount('bolt'), 22);
  assert.equal(fastenerCatalogueCount('stud'), 10);
  assert.equal(fastenerCatalogueCount('nut'), 4);
  assert.equal(fastenerCatalogueCount('washer'), 4);
  assert.equal(fastenerCatalogueCount('bolt', 'M16'), 9);
  assert.equal(fastenerCatalogueCount('nut', 'M16'), 1);

  const total =
    fastenerCatalogueCount('bolt') +
    fastenerCatalogueCount('stud') +
    fastenerCatalogueCount('nut') +
    fastenerCatalogueCount('washer');
  assert.equal(total, FASTENERS.length);
});

test('bolt, stud, nut and washer estimates match the DIN geometry', () => {
  const bolt = calculateFastener({ type: 'bolt', size: 'M16', lengthMm: 100, quantity: 2 });
  close(bolt.volumeCm3, 45.6687, 1e-4, 'bolt volume');
  close(bolt.plainMassKg, 0.3585, 1e-4, 'bolt plain');
  close(bolt.massKg, 0.3636, 1e-4, 'bolt galvanized');
  close(bolt.surfaceM2, 0.0147, 1e-4, 'bolt surface');

  const stud = calculateFastener({ type: 'stud', size: 'M20', lengthMm: 500 });
  close(stud.volumeCm3, 157.0796, 1e-4, 'stud volume');
  close(stud.massKg, 1.2441, 1e-4, 'stud mass');

  const nut = calculateFastener({ type: 'nut', size: 'M16', quantity: 4 });
  close(nut.volumeCm3, 14.1863, 1e-4, 'nut volume');
  close(nut.massKg, 0.1152, 1e-4, 'nut mass');

  const washer = calculateFastener({ type: 'washer', size: 'M16', quantity: 4 });
  close(washer.volumeCm3, 5.7585, 1e-4, 'washer volume');
  close(washer.massKg, 0.0472, 1e-4, 'washer mass');
});

test('fastener input errors are reported, not guessed', () => {
  assert.throws(() => calculateFastener({ type: 'bolt', size: 'M30', lengthMm: 100 }), /جدول ابعاد/);
  assert.throws(() => calculateFastener({ type: 'bolt', size: 'M16' }), /طول پیچ/);
  assert.throws(() => calculateFastener({ type: 'nut', size: 'M16', quantity: 0 }), /تعداد/);
});

test('square washer volume and galvanizing match the source formulas', () => {
  const result = calculateSquareWasher({
    sideMm: 50,
    thicknessMm: 5,
    holeDiameterMm: 12,
    quantity: 1,
  });
  close(result.volumeCm3, 11.9345, 1e-4, 'volume');
  close(result.plainMassKg, 0.0937, 1e-4, 'plain mass');
  close(result.massKg, 0.0967, 1e-4, 'galvanized mass');
  close(result.surfaceM2, 0.006, 1e-4, 'surface');

  assert.throws(
    () => calculateSquareWasher({ sideMm: 20, thicknessMm: 5, holeDiameterMm: 20 }),
    /کوچک‌تر/
  );
});

test('coating thickness bands follow the source table', () => {
  assert.equal(coatingRate(8), 610);
  assert.equal(coatingRate(6), 610);
  assert.equal(coatingRate(5), 505);
  assert.equal(coatingRate(3), 505);
  assert.equal(coatingRate(2), 395);
});

test('split totals follow the purchase groups', () => {
  const groups = summarizeWeightsByGroup([
    { massKg: 1.4, volumeCm3: 1176.4323, group: 'insulator' },
    { massKg: 0.7, volumeCm3: null, group: 'insulator' },
    { massKg: 3.871, volumeCm3: 480.2577, group: 'steel' },
    { massKg: 0.3636, volumeCm3: 45.6687, group: 'fastener' },
    { massKg: 0.0967, volumeCm3: 11.9345, group: 'fastener' },
  ]);

  assert.deepEqual(groups.map((group) => group.group), ['insulator', 'steel', 'fastener']);
  const [insulator, steel, fastener] = groups;
  assert.equal(insulator.label, 'مقره');
  assert.equal(insulator.count, 2);
  close(insulator.totalMassKg, 2.1, 1e-9, 'insulator mass');
  close(insulator.totalVolumeCm3, 1176.4323, 1e-4, 'insulator volume');
  assert.equal(steel.count, 1);
  close(steel.totalMassKg, 3.871, 1e-9, 'steel mass');
  assert.equal(fastener.count, 2);
  close(fastener.totalMassKg, 0.4603, 1e-9, 'fastener mass');
  close(fastener.totalVolumeCm3, 57.6032, 1e-4, 'fastener volume');

  const empty = summarizeWeightsByGroup([]);
  assert.equal(empty.length, 3);
  assert.ok(empty.every((group) => group.count === 0 && group.totalMassKg === 0));
});

test('stored bills round-trip and malformed rows are dropped', () => {
  const items = [
    { id: 'w-1', label: 'ANSI 55-2 × 2', detail: 'وزن واحد 0.7 kg', massKg: 1.4, volumeCm3: 1176.4323, group: 'insulator' },
    { id: 'w-2', label: 'L 50×50×5 × 1', detail: 'طول 1 m', massKg: 3.871, volumeCm3: null, group: 'steel' },
  ];

  const stored = serializeWeightItems(items);
  assert.equal(stored.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(stored)), items);

  const restored = parseWeightLineItems(JSON.parse(JSON.stringify(stored)));
  assert.deepEqual(restored, items);

  const parsed = parseWeightLineItems([
    { label: 'بدون گروه', massKg: 1 },
    { label: 'گروه ناشناخته', massKg: 1, group: 'concrete' },
    { label: 'وزن نامعتبر', massKg: 'heavy', group: 'steel' },
    { massKg: 2, group: 'fastener' },
    null,
    'text',
  ]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].label, 'قلم بدون نام');
  assert.equal(parsed[0].massKg, 2);
  assert.equal(parsed[0].group, 'fastener');
  assert.equal(parsed[0].id, 'stored-4');

  assert.deepEqual(parseWeightLineItems(null), []);
  assert.deepEqual(parseWeightLineItems({ items: [] }), []);
});

test('the printed report carries the split totals', () => {
  const payload = buildWeightsReportPayload(
    [
      { id: 'w-1', label: 'ANSI 55-2 × 2', detail: '', massKg: 1.4, volumeCm3: 1176.4323, group: 'insulator' },
      { id: 'w-2', label: 'L 50×50×5 × 1', detail: '', massKg: 3.871, volumeCm3: 480.2577, group: 'steel' },
      { id: 'w-3', label: 'پیچ شش‌گوش M16×100 × 2', detail: '', massKg: 0.3636, volumeCm3: 45.6687, group: 'fastener' },
      { id: 'w-4', label: 'واشر چهارگوش 50×5 × 1', detail: '', massKg: 0.0967, volumeCm3: 11.9345, group: 'fastener' },
    ],
    { title: 'وزن و حجم متعلقات شبکه توزیع', subtitle: '4 قلم · 5.731 kg' }
  );

  assert.equal(payload.title, 'وزن و حجم متعلقات شبکه توزیع');
  assert.equal(payload.subtitle, '4 قلم · 5.731 kg');
  assert.deepEqual(payload.sections.map((section) => section.title), [
    'اقلام محاسبه‌شده',
    'جمع کل',
    'جمع‌های تفکیک‌شده',
  ]);

  const split = payload.sections[2];
  assert.deepEqual(split.rows, [
    { label: 'مقره', value: '1.4 kg · 1176.4 cm³ · 1 قلم' },
    { label: 'فولاد (نبشی، ناودانی، تسمه، میلگرد)', value: '3.871 kg · 480.3 cm³ · 1 قلم' },
    { label: 'پیچ و مهره و واشر', value: '0.46 kg · 57.6 cm³ · 2 قلم' },
  ]);
  assert.match(split.note, /واشر چهارگوش/);

  const totals = payload.sections[1].rows;
  assert.ok(totals.some((row) => row.label === 'وزن کل' && row.value === '5.731 kg'));
  assert.equal(payload.notes.length > 0, true);

  const empty = buildWeightsReportPayload([], { title: 'الف', subtitle: 'ب' });
  assert.deepEqual(empty.sections[0].rows, [{ label: 'وضعیت', value: 'قلمی ثبت نشده است.' }]);
  assert.ok(empty.sections[2].rows.every((row) => row.value === '0 kg · 0 cm³ · 0 قلم'));
});

test('the Excel export carries every item and the split totals', () => {
  const csv = buildWeightsCsv(
    [
      { id: 'w-1', label: 'ANSI 55-2 × 2', detail: 'وزن واحد 0.7 kg', massKg: 1.4, volumeCm3: 1176.4323, group: 'insulator' },
      { id: 'w-2', label: 'واشر چهارگوش 50×5, سوراخ Ø12', detail: '', massKg: 0.0967, volumeCm3: 11.9345, group: 'fastener' },
    ],
    { title: 'گزارش وزن و حجم متعلقات شبکه توزیع', generatedAt: new Date('2026-12-01T10:00:00Z') }
  );

  assert.ok(csv.startsWith('\uFEFF'), 'the BOM keeps Persian text readable in Excel');
  assert.ok(csv.endsWith('\r\n'));

  const lines = csv.split('\r\n');
  assert.equal(lines[0], '\uFEFFگزارش وزن و حجم متعلقات شبکه توزیع');
  assert.equal(lines[1], 'تاریخ,2026-12-01');

  const headerIndex = lines.indexOf('گروه,شرح قلم,جزئیات,وزن (kg),حجم (cm³)');
  assert.ok(headerIndex > 0, 'the item table has a header row');
  assert.equal(lines[headerIndex + 1], 'مقره,ANSI 55-2 × 2,وزن واحد 0.7 kg,1.4,1176.4323');
  // A label holding a comma is quoted, so it stays in one cell.
  assert.equal(lines[headerIndex + 2], 'پیچ و مهره و واشر,"واشر چهارگوش 50×5, سوراخ Ø12",,0.0967,11.9345');

  const grandIndex = lines.indexOf('جمع کل');
  assert.ok(grandIndex > 0);
  assert.equal(lines[grandIndex + 1], 'تعداد اقلام,2');
  assert.equal(lines[grandIndex + 2], 'وزن کل (kg),1.4967');
  assert.equal(lines[grandIndex + 3], 'حجم کل (cm³),1188.3668');

  const splitIndex = lines.indexOf('جمع‌های تفکیک‌شده');
  assert.ok(splitIndex > 0);
  assert.deepEqual(lines.slice(splitIndex + 2, splitIndex + 5), [
    'مقره,1,1.4,1176.4323',
    'فولاد (نبشی، ناودانی، تسمه، میلگرد),0,0,0',
    'پیچ و مهره و واشر,1,0.0967,11.9345',
  ]);

  const empty = buildWeightsCsv([], { title: 'الف', generatedAt: new Date('2026-12-01T10:00:00Z') });
  assert.ok(empty.includes('تعداد اقلام,0'));
  assert.ok(!empty.includes(',,'), 'no stray empty item rows');
});

test('totals add mass and volume of every line', () => {
  const summary = summarizeWeights([
    { massKg: 1.4, volumeCm3: 1176.4323 },
    { massKg: 3.871, volumeCm3: 480.2577 },
    { massKg: 0.5 },
  ]);

  assert.equal(summary.count, 3);
  close(summary.totalMassKg, 5.771, 1e-6, 'total mass');
  close(summary.totalVolumeCm3, 1656.69, 1e-4, 'total volume');
  close(summary.totalVolumeM3, 0.001657, 1e-9, 'cubic metres');
});
