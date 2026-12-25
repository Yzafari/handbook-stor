import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  filterUsefulItems,
  resolveActiveCategoryId,
  tabMirrorStyle,
  usefulEmptyMessage,
} from '../src/features/useful-links/model.ts';

const screen = await readFile(new URL('../src/app/useful-links.tsx', import.meta.url), 'utf8');

const CATEGORIES = [
  { key: 'government', label: 'خدمات دولت، هویت و حقوقی' },
  { key: 'tenders', label: 'مناقصات و معاملات' },
  { key: 'postal', label: 'خدمات پستی' },
];
const ITEMS = [
  { id: '1', title: 'دولت هوشمند', category: 'government' },
  { id: '2', title: 'سامانه تدارکات', category: 'tenders' },
  { id: '3', title: 'پست من', category: 'postal' },
];

test('the first category is selected in the same render that receives the data', () => {
  assert.equal(resolveActiveCategoryId(CATEGORIES, ''), 'government');
  assert.deepEqual(
    filterUsefulItems(ITEMS, CATEGORIES, '', '').map((item) => item.id),
    ['1'],
    'the first render with data must show the first category, not an empty list',
  );
  assert.equal(usefulEmptyMessage(ITEMS.length, ''), 'سرویسی در این دسته‌بندی ثبت نشده است.');
  assert.notEqual(usefulEmptyMessage(ITEMS.length, ''), 'لینکی با این عبارت پیدا نشد.');
});

test('a valid selection wins and an unknown selection falls back to the first category', () => {
  assert.equal(resolveActiveCategoryId(CATEGORIES, 'postal'), 'postal');
  assert.equal(resolveActiveCategoryId(CATEGORIES, 'missing'), 'government');
  assert.equal(resolveActiveCategoryId([], 'postal'), '');
});

test('search covers every category and tab selection resets the search', () => {
  assert.deepEqual(
    filterUsefulItems(ITEMS, CATEGORIES, 'government', 'پست').map((item) => item.id),
    ['3'],
  );
  const selected = filterUsefulItems(ITEMS, CATEGORIES, 'tenders', '');
  assert.deepEqual(selected.map((item) => item.id), ['2']);
  assert.equal(
    filterUsefulItems([], CATEGORIES, 'tenders', '').length,
    0,
    'selecting a tab with an empty query shows that tab only',
  );
});

test('empty messages match the web page', () => {
  assert.equal(usefulEmptyMessage(0, ''), 'هنوز لینکی روی سرور ثبت نشده است.');
  assert.equal(usefulEmptyMessage(3, ' ناموجود '), 'لینکی با این عبارت پیدا نشد.');
});

test('the RTL tab strip starts at the right edge and the LTR strip starts at the left', () => {
  assert.deepEqual(tabMirrorStyle(true), { transform: [{ scaleX: -1 }] });
  assert.equal(tabMirrorStyle(false), undefined);

  // The strip and every tab are mirrored in RTL; without mirroring the tabs on
  // the LTR-pinned root, RTL would show the last tabs at the left edge instead
  // of the first tab at the right edge.
  const mirrorUses = screen.match(/tabMirrorStyle\(isRTL\)/g) ?? [];
  assert.ok(mirrorUses.length >= 2, 'ScrollView and each tab must apply the RTL mirror');
  assert.match(screen, /<ScrollView[\s\S]*?style=\{\[styles\.tabsScroll, tabMirrorStyle\(isRTL\)\]\}/);
  assert.match(screen, /styles\.tabBtn,\s*tabMirrorStyle\(isRTL\),/);
  assert.match(screen, /const \{ isDark, isRTL, textAlign, rowDirection, writingDirection \} = useDesignTokens\(\);/);
  assert.match(screen, /tabsWrapper: \{ flexDirection: 'row', gap: 8, paddingBottom: 4 \}/);
  assert.match(screen, /tabBtn: \{ flexGrow: 0, flexShrink: 0, /);
  assert.match(screen, /tabText: \{ fontSize: 13\.5 \}/);
});

test('the screen uses the shared model and does not set the default tab in an effect', () => {
  assert.match(screen, /const activeCategoryId = resolveActiveCategoryId\(categories, selectedCategoryId\);/);
  assert.match(screen, /filterUsefulItems\(items, categories, selectedCategoryId, search\)/);
  assert.match(screen, /usefulEmptyMessage\(items\.length, search\)/);
  const effectBodies = [...screen.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\}, \[/g)].map((match) => match[1]);
  assert.ok(effectBodies.length > 0, 'the load effect must exist');
  for (const body of effectBodies) {
    assert.ok(!body.includes('setSelectedCategoryId'), 'default tab must not wait for an effect');
  }
  assert.doesNotMatch(screen, /setSelectedCategoryId\(categories/, 'the default tab must be derived, not stored by an effect');
});

test('the removed sections stay removed on mobile', () => {
  for (const removed of ['همه دسته‌ها', 'سرویس‌های پرکاربرد', 'علاقه‌مندی', 'بروزرسانی', 'FAVORITES_AREA']) {
    assert.ok(!screen.includes(removed), `${removed} must not be on the page`);
  }
});
