import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  advanceDepreciation,
  advancePayment,
  contractAdjustment,
  contractCalculator,
  contractClearance,
  contractPercent,
  daysUntil,
  deadlineStatus,
  eidiSenavat,
  insuranceShare,
  leaveBalance,
  percentAnalysis,
  pettyCashSummary,
  warehouseSummary,
} from '../src/features/technical-tools/services/financial.service.ts';

test('financial math matches the web calculations', () => {
  assert.equal(contractPercent({ amount: 1_000_000_000, percent: 10 }).newAmount, 1_100_000_000);
  assert.equal(contractPercent({ amount: 1_000_000_000, percent: 10, mode: 'minus' }).newAmount, 900_000_000);
  assert.equal(insuranceShare({ baseSalary: 100_000_000 }).total, 30_000_000);
  assert.equal(contractClearance({ amount: 1_000_000_000 }).net, 1_000_000_000 - 166_700_000 - 50_000_000 - 50_000_000);
  assert.equal(contractCalculator({ amount: 1_000_000_000, insurancePercent: 10, taxPercent: 5 }).remaining, 850_000_000);
  assert.equal(advancePayment({ amount: 1_000_000_000, percent: 20 }).advance, 200_000_000);
  assert.equal(contractAdjustment({ amount: 1_000_000_000, oldIndex: 100, newIndex: 125 }).adjusted, 1_250_000_000);
  assert.equal(contractAdjustment({ amount: 1_000_000_000, mode: 'coefficient', coefficient: 1.25 }).adjustment, 250_000_000);
  assert.equal(advanceDepreciation({ advanceAmount: 200_000_000, paidInstallments: 2 }).recovered, 80_000_000);
  assert.equal(eidiSenavat({ monthlySalary: 100_000_000, workedMonths: 12, serviceYears: 3, eidiCap: 300_000_000 }).total, 500_000_000);
  assert.equal(leaveBalance({ serviceYears: 3, usedDays: 10 }).remaining, 68);
  assert.equal(percentAnalysis({ total: 1_000_000_000, items: [{ label: 'a', percent: 40 }], oldValue: 100, newValue: 125 }).changePercent, 25);
  assert.equal(pettyCashSummary(50_000_000, [{ amount: 10_000_000 }]).remaining, 40_000_000);
  assert.equal(warehouseSummary([{ incoming: 10, outgoing: 4, unitPrice: 1000 }]).totalValue, 6000);
  assert.equal(daysUntil('2026-12-23', new Date('2026-12-20T00:00:00')), 3);
  assert.equal(deadlineStatus(3, 7).alarm, true);
  assert.equal(deadlineStatus(20, 7).alarm, false);
});

test('mobile and web registries expose the same financial tool ids', async () => {
  const mobileSource = await readFile(new URL('../src/features/technical-tools/registry/tools.registry.ts', import.meta.url), 'utf8');
  const webSource = await readFile(new URL('../../frontend/src/features/technical-tools/registry.js', import.meta.url), 'utf8');
  const ids = (source) => [...source.matchAll(/id:\s*'(financial\.[^']+)'/g)].map((match) => match[1]).sort();

  const mobileIds = ids(mobileSource);
  const webIds = ids(webSource);
  assert.equal(mobileIds.length, 14);
  assert.deepEqual(mobileIds, webIds);
  assert.ok(mobileSource.includes("financial: 'مالی و اداری'"));
  assert.ok(mobileSource.includes("category: 'financial'"));
});

test('tools screen has no all tab and adds the financial tab after civil', async () => {
  const source = await readFile(new URL('../src/features/technical-tools/screens/TechnicalToolsScreen.tsx', import.meta.url), 'utf8');
  const filters = source.slice(source.indexOf('CATEGORY_FILTERS'), source.indexOf('];', source.indexOf('CATEGORY_FILTERS')));
  assert.ok(!filters.includes("'all'"));
  assert.ok(!filters.includes('همه'));
  const keys = [...filters.matchAll(/key:\s*'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(keys, ['electrical', 'mechanical', 'civil', 'financial']);
  assert.ok(source.includes("useState<CategoryFilter>('electrical')"));
  assert.ok(source.includes('<FloatingCalculator />'));
});

test('financial tool screen registers all 14 tools and every page has a PDF action', async () => {
  const source = await readFile(new URL('../src/features/technical-tools/tools/financial/FinancialToolScreen.tsx', import.meta.url), 'utf8');
  const screenIds = [...source.matchAll(/'financial\.[^']+':\s*\w+Screen/g)];
  assert.equal(screenIds.length, 14);
  assert.ok(source.includes('printToolReport'));
  assert.ok(source.includes('accessibilityLabel="دریافت PDF"'));
  assert.ok(source.includes('AsyncStorage'));
  assert.ok(source.includes('Notifications.scheduleNotificationAsync'));
});
