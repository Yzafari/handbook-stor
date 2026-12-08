import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression as ev } from '../src/core/calculations/expression.js';

const DEG = { angleMode: 'DEG' };
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `expected ${expected}, got ${actual}`);

test('degree mode works at any parenthesis depth', () => {
  near(ev('sin(30)', DEG), 0.5);
  near(ev('sin((30))', DEG), 0.5);
  near(ev('sin(((29)))', DEG), Math.sin((29 * Math.PI) / 180));
  near(ev('sin((1+(29)))', DEG), 0.5);
  near(ev('cos(60)', DEG), 0.5);
  near(ev('tan(45)', DEG), 1);
});

test('inverse trig returns degrees in DEG mode', () => {
  near(ev('asin(0.5)', DEG), 30);
  near(ev('acos(0.5)', DEG), 60);
  near(ev('atan(1)', DEG), 45);
});

test('radian mode is the default and unchanged', () => {
  near(ev('sin(pi/2)'), 1);
  near(ev('sin(pi/2)', { angleMode: 'RAD' }), 1);
  near(ev('asin(1)'), Math.PI / 2);
});

test('percent after + or - is taken from the left side', () => {
  near(ev('100-20%'), 80);
  near(ev('100+10%'), 110);
  near(ev('50%'), 0.5);
  near(ev('200*10%'), 20);
  near(ev('(100-20%)*2'), 160);
  near(ev('100-20%-10%'), 72);
});

test('comma is accepted only as a thousands separator', () => {
  near(ev('1,500+2'), 1502);
  near(ev('۱٬۵۰۰+۲'), 1502);
  near(ev('1,234,567'), 1234567);
  near(ev('1،5+0'), 1.5);
  assert.throws(() => ev('1,5'), /ویرگول/);
  assert.throws(() => ev('1,5000'), /ویرگول/);
});

test('domain errors still throw', () => {
  assert.throws(() => ev('asin(2)', DEG));
  assert.throws(() => ev('1/0'));
});