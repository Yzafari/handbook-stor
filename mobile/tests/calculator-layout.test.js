import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/app/calculator.tsx', import.meta.url), 'utf8');

/** Returns the body of a `name: { ... }` style rule. */
function styleRule(name) {
  const start = source.indexOf(`${name}: {`);
  assert.ok(start >= 0, `style rule "${name}" must exist`);
  const end = source.indexOf('\n  ', start + name.length + 4);
  return source.slice(start, end === -1 ? source.length : end);
}

test('keypad rows use fixed-width columns without horizontal gap or flex-grow', () => {
  // Flex children plus `gap` shrank keys on some Android builds and drew the
  // digits on top of each other. Fixed percentage keys with space-between do
  // not depend on gap or flex distribution at all.
  for (const rule of ['functionRow', 'keyRow', 'tabs']) {
    const body = styleRule(rule);
    assert.match(body, /justifyContent: 'space-between'/, `${rule} must spread its columns`);
    assert.doesNotMatch(body, /\bgap:/, `${rule} must not depend on gap`);
  }

  assert.match(source, /const KEY_WIDTH = '23\.5%' as const;/);
  assert.match(styleRule('key'), /width: KEY_WIDTH/);
  assert.match(styleRule('key'), /flexShrink: 0/);
  assert.match(styleRule('functionKey'), /width: FUNCTION_KEY_WIDTH/);
  assert.match(styleRule('tab'), /width: KEY_WIDTH/);
  assert.doesNotMatch(styleRule('key'), /flex:\s*1/);
});

test('keypad does not rely on runtime width measurement any more', () => {
  assert.doesNotMatch(source, /measuredKey/);
  assert.doesNotMatch(source, /keyFallback/);
  assert.doesNotMatch(source, /gridWidth/);
  assert.doesNotMatch(source, /<View\s+style=\{s\.gridWrap\}\s+onLayout/);
});

test('digits keep the standard left-to-right calculator order', () => {
  assert.ok(source.includes("['7', '8', '9', '×'],"));
  assert.ok(source.includes("['4', '5', '6', '−'],"));
  assert.ok(source.includes("['1', '2', '3', '+'],"));
  assert.ok(source.includes("['(', '0', ',', ')'],"));
  assert.match(source, /const ltrRow = Platform\.OS === 'web' \? null : \(\{ direction: 'ltr' as const \}\);/);
});

test('key labels are plain text and the number display stays isolated LTR', () => {
  // Single-character keys need no bidi isolate marks; the expression and the
  // result do, so mixed Persian digits and operators keep their typed order.
  assert.doesNotMatch(source, /ltrIsolate\(key\)/);
  assert.match(source, /\{ltrIsolate\(expression \? pretty\(expression\) : toFa\('0'\)\)\}/);
  assert.match(source, /\{shown \? ltrIsolate\(`= \$\{toFa\(shown\)\}`\) : ' '\}/);
  assert.match(source, /s\.result[^\n]*adjustsFontSizeToFit/);
});

test('scientific keys form two rows of eight smaller keys', () => {
  const rows = source.slice(source.indexOf('const FUNCTION_ROWS'), source.indexOf('];', source.indexOf('const FUNCTION_ROWS')));
  const rowLines = [...rows.matchAll(/\[([^\]]+)\]/g)].map(match => match[1].split(',').length);
  assert.deepEqual(rowLines, [8, 8]);
  assert.match(styleRule('functionKey'), /height: 32/);
});

test('recent calculations and refresh are removed from the calculator', () => {
  assert.doesNotMatch(source, /recentCalculations/);
  assert.doesNotMatch(source, /refreshBtn/);
  assert.doesNotMatch(source, /historyRow/);
});

test('display expression and result use high-contrast light text inside the card', () => {
  assert.match(styleRule('expression'), /color: '#FFFFFF'/);
  assert.match(styleRule('expression'), /fontSize: 2[6-9]/);
  assert.match(styleRule('result'), /color: '#7CFFB2'/);
  assert.match(styleRule('result'), /fontSize: 3[0-9]/);
  assert.match(styleRule('displayBody'), /direction: 'ltr'/);
});

test('equals button is rendered inside the display card, before the keypad', () => {
  const idxEquals = source.indexOf('onPress={calculate}');
  const idxGridWrap = source.indexOf('s.gridWrap');
  assert.ok(idxEquals >= 0, 'equals button must exist');
  assert.ok(idxGridWrap >= 0, 'keypad must exist');
  assert.ok(idxEquals < idxGridWrap, 'equals must be inside the display card, above the keypad');
});

test('C, backspace and percent keys use high-contrast colors', () => {
  assert.match(styleRule('keyClear'), /backgroundColor: '#E53935'/);
  assert.match(styleRule('keyTextClear'), /color: '#FFFFFF'/);
  assert.match(styleRule('keyDel'), /backgroundColor: '#455A64'/);
  assert.match(styleRule('keyPercent'), /backgroundColor: '#455A64'/);
  assert.match(styleRule('keyTextPercent'), /color: '#ECEFF1'/);
});

test('mode buttons distinguish active state', () => {
  assert.match(styleRule('settingSelected'), /backgroundColor: '#FFFFFF'/);
  assert.match(styleRule('settingTextSelected'), /color: '#0B2F63'/);
});
