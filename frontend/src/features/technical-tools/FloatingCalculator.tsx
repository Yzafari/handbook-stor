import { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, ChevronDown, Delete, History, RefreshCw, X } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';

import { evaluateExpression, formatCalculatorResult } from './calculatorExpression.js';

type CalcTab = 'Calc' | 'Complex' | 'Convert' | 'Graph';
const TAB_LABELS: Record<CalcTab, string> = { Graph: 'نمودار', Convert: 'تبدیل واحد', Complex: 'مختلط', Calc: 'محاسبه' };
const TAB_ORDER: CalcTab[] = ['Graph', 'Convert', 'Complex', 'Calc'];

const FUNCTION_ROWS = [
  ['sin(', 'cos(', 'tan(', 'sqrt('],
  ['asin(', 'acos(', 'atan(', 'log('],
  ['ln(', 'abs(', 'pi', 'e'],
  ['^', '*', '/', '−'],
];

const KEYPAD_ROWS = [
  ['C', 'DEL', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['(', '0', ',', ')'],
];

const KEY_TO_EXPRESSION = { '×': '*', '÷': '/', '−': '-', ',': '.' };
const GRAPH_COLORS = ['#18D68C', '#3B9EFF', '#FFC21A', '#FF7A9A', '#B79CFF'];
const GRAPH_SAMPLES = 120;
const HISTORY_KEY = 'gridhand.calculator.history';

const fromFa = (value) => value.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const toFa = (v) => v.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).replace(/\./g, '٫');
const pretty = (v) => toFa(v.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−'));
const cleanNumber = (n) => (Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(12)));

const CONVERSIONS = [
  { category: 'طول', units: ['m', 'km', 'cm', 'mm', 'ft', 'in'], factors: [1, 1000, 0.01, 0.001, 0.3048, 0.0254] },
  { category: 'جرم', units: ['kg', 'g', 'mg', 't', 'lb'], factors: [1, 0.001, 0.000001, 1000, 0.45359237] },
  { category: 'زمان', units: ['s', 'min', 'h', 'day'], factors: [1, 60, 3600, 86400] },
  { category: 'توان', units: ['W', 'kW', 'MW', 'HP'], factors: [1, 1000, 1000000, 745.699872] },
  { category: 'انرژی', units: ['J', 'kJ', 'Wh', 'kWh'], factors: [1, 1000, 3600, 3600000] },
  { category: 'ولتاژ', units: ['V', 'mV', 'kV'], factors: [1, 0.001, 1000] },
  { category: 'جریان', units: ['A', 'mA', 'kA'], factors: [1, 0.001, 1000] },
  { category: 'مقاومت', units: ['Ω', 'mΩ', 'kΩ', 'MΩ'], factors: [1, 0.001, 1000, 1000000] },
];

function formatComplex({ re, im }) {
  const a = cleanNumber(re);
  const b = cleanNumber(im);
  if (b === 0) return String(a);
  if (a === 0) return `${b}i`;
  return `${a}${b < 0 ? '' : '+'}${b}i`;
}

function parseComplex(value) {
  const input = value.replace(/\s/g, '').replace(/−/g, '-').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (!input) throw new Error('مقدار مختلط را وارد کن');
  const polar = /^([+-]?(?:\d+\.?\d*|\.\d+))∠([+-]?(?:\d+\.?\d*|\.\d+))(?:°)?$/.exec(input);
  if (polar) {
    const radius = Number(polar[1]);
    const angle = (Number(polar[2]) * Math.PI) / 180;
    return { re: radius * Math.cos(angle), im: radius * Math.sin(angle) };
  }
  const rectangular = /^([+-]?(?:\d+\.?\d*|\.\d+))?([+-](?:\d+\.?\d*|\.\d+))?i$/.exec(input);
  if (rectangular) {
    const real = rectangular[1] ? Number(rectangular[1]) : 0;
    const imaginary = rectangular[2] || '+1';
    return { re: real, im: imaginary === '+' ? 1 : imaginary === '-' ? -1 : Number(imaginary) };
  }
  const real = Number(input);
  if (!Number.isFinite(real)) throw new Error('فرمت عدد مختلط معتبر نیست');
  return { re: real, im: 0 };
}

function operateComplex(a, b, op) {
  let result;
  if (op === '+') result = { re: a.re + b.re, im: a.im + b.im };
  else if (op === '−') result = { re: a.re - b.re, im: a.im - b.im };
  else if (op === '×') result = { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
  else if (op === '÷') {
    const den = b.re * b.re + b.im * b.im;
    if (den === 0) throw new Error('تقسیم بر صفر مجاز نیست');
    result = { re: (a.re * b.re + a.im * b.im) / den, im: (a.im * b.re - a.re * b.im) / den };
  } else throw new Error('عملگر مختلط معتبر نیست');
  if (!Number.isFinite(result.re) || !Number.isFinite(result.im)) throw new Error('نتیجه خارج از دامنه مجاز است');
  return { re: cleanNumber(result.re), im: cleanNumber(result.im) };
}

function loadHistory() {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function readAngleAndNotation() {
  try {
    const raw = window.localStorage.getItem('gridhand.calculator.settings');
    if (!raw) return { angleMode: 'DEG', notation: 'ENG', fixDigits: 2 };
    const parsed = JSON.parse(raw);
    return {
      angleMode: parsed.angleMode === 'RAD' ? 'RAD' : 'DEG',
      notation: ['ENG', 'SCI', 'FIX'].includes(parsed.notation) ? parsed.notation : 'ENG',
      fixDigits: Number.isFinite(parsed.fixDigits) ? parsed.fixDigits : 2,
    };
  } catch {
    return { angleMode: 'DEG', notation: 'ENG', fixDigits: 2 };
  }
}

export default function FloatingCalculator() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<CalcTab>('Calc');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(loadHistory);
  const initial = useMemo(readAngleAndNotation, []);
  const [angleMode, setAngleMode] = useState<'DEG' | 'RAD'>(initial.angleMode);
  const [notation, setNotation] = useState<'ENG' | 'SCI' | 'FIX'>(initial.notation);
  const [fixDigits, setFixDigits] = useState(initial.fixDigits);

  const [complexA, setComplexA] = useState('3+4i');
  const [complexB, setComplexB] = useState('1+2i');
  const [complexOp, setComplexOp] = useState('×');
  const [complexResult, setComplexResult] = useState('');
  const [complexError, setComplexError] = useState('');

  const [conversionIndex, setConversionIndex] = useState(0);
  const [fromUnit, setFromUnit] = useState(0);
  const [toUnit, setToUnit] = useState(1);
  const [conversionInput, setConversionInput] = useState('1');

  const [graphFunctions, setGraphFunctions] = useState([{ id: 'g1', expression: 'sin(x)', color: GRAPH_COLORS[0] }]);
  const [graphRange, setGraphRange] = useState('10');
  const [graphSeries, setGraphSeries] = useState([]);
  const [graphError, setGraphError] = useState('');
  const panelRef = useRef(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('gridhand.calculator.settings', JSON.stringify({ angleMode, notation, fixDigits }));
    } catch {
      // Storage may be full or disabled.
    }
  }, [angleMode, notation, fixDigits]);

  const formatDisplay = (value) => {
    if (!Number.isFinite(value)) return '—';
    if (notation === 'SCI') return value.toExponential(fixDigits);
    if (notation === 'FIX') return value.toFixed(fixDigits);
    return formatCalculatorResult(value);
  };

  const prepared = useMemo(() => fromFa(expression), [expression]);
  const preview = useMemo(() => {
    if (!prepared.trim()) return null;
    try {
      return formatDisplay(evaluateExpression(prepared, { angleMode }));
    } catch {
      return null;
    }
  }, [prepared, notation, fixDigits, angleMode]);

  const appendKey = (key) => {
    setError('');
    setResult(null);
    setExpression((value) => (value + (KEY_TO_EXPRESSION[key] ?? key)).slice(0, 120));
  };

  const pressKey = (key) => {
    setError('');
    setResult(null);
    if (key === 'C') {
      setExpression('');
      return;
    }
    if (key === 'DEL') {
      setExpression((value) => value.slice(0, -1));
      return;
    }
    appendKey(key);
  };

  const calculate = () => {
    try {
      const value = evaluateExpression(prepared, { angleMode });
      const shown = formatDisplay(value);
      setResult(shown);
      setError('');
      const entry = { id: `${Date.now()}`, expression, result: shown };
      setHistory((list) => {
        const next = [entry, ...list].slice(0, 8);
        try {
          window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : 'محاسبه ناموفق بود');
    }
  };

  const runComplex = () => {
    try {
      const value = operateComplex(parseComplex(complexA), parseComplex(complexB), complexOp);
      setComplexResult(formatComplex(value));
      setComplexError('');
    } catch (caught) {
      setComplexResult('');
      setComplexError(caught instanceof Error ? caught.message : 'محاسبه اعداد مختلط ناموفق بود');
    }
  };

  const conversionGroup = CONVERSIONS[conversionIndex];
  const conversion = useMemo(() => {
    const value = Number(fromFa(conversionInput));
    if (!Number.isFinite(value)) return null;
    return (value * conversionGroup.factors[fromUnit]) / conversionGroup.factors[toUnit];
  }, [conversionInput, conversionIndex, fromUnit, toUnit]);

  const runGraph = () => {
    try {
      const range = Number(fromFa(graphRange));
      if (!Number.isFinite(range) || range <= 0 || range > 100000) throw new Error('بازه نمودار باید عددی مثبت باشد');
      const active = graphFunctions.filter((item) => item.expression.trim());
      if (!active.length) throw new Error('حداقل یک تابع برای رسم وارد کن');
      const series = active.map((item) => {
        const points = [];
        for (let i = 0; i <= GRAPH_SAMPLES; i++) {
          const x = -range + (2 * range * i) / GRAPH_SAMPLES;
          const formula = item.expression.replace(/\bx\b/gi, `(${x})`);
          const y = evaluateExpression(fromFa(formula), { angleMode });
          if (!Number.isFinite(y)) throw new Error(`تابع ${item.expression.trim()} در این بازه مقدار نامعتبر دارد`);
          points.push({ x: Number(x.toFixed(3)), y: Number(y.toFixed(4)), [item.id]: Number(y.toFixed(4)) });
        }
        return { ...item, points };
      });
      const merged = series[0].points.map((point, index) => {
        const row = { x: point.x };
        series.forEach((item) => {
          row[item.id] = item.points[index].y;
        });
        return row;
      });
      setGraphSeries({ list: series, data: merged });
      setGraphError('');
    } catch (caught) {
      setGraphSeries([]);
      setGraphError(caught instanceof Error ? caught.message : 'رسم نمودار ناموفق بود');
    }
  };

  const shown = result ?? preview;
  const group = CONVERSIONS[conversionIndex];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="باز کردن ماشین حساب"
        className="no-print fixed bottom-6 left-6 z-40 flex h-14 items-center gap-2 rounded-2xl bg-emerald-500 px-4 font-extrabold text-slate-950 shadow-lg transition hover:bg-emerald-400"
      >
        <Calculator className="size-6" />
        ماشین حساب
      </button>
    );
  }

  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-3 sm:inset-auto sm:bottom-4 sm:left-4 sm:w-[380px] sm:px-0">
      <div ref={panelRef} className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
            <Calculator className="size-5 text-emerald-600" />
            ماشین حساب
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="بستن ماشین حساب"
            className="flex size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <div className="grid grid-cols-4 gap-2">
            {TAB_ORDER.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setTab(item);
                  setError('');
                }}
                className={`rounded-xl border px-2 py-2.5 text-xs font-bold ${
                  tab === item
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {TAB_LABELS[item]}
              </button>
            ))}
          </div>

          {tab === 'Calc' && (
            <>
              <div className="rounded-3xl border border-[#16304F] bg-gradient-to-br from-[#0B2F63] to-[#06152B] p-4">
                <div className="mb-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAngleMode((v) => (v === 'DEG' ? 'RAD' : 'DEG'))}
                    className="min-w-11 rounded-lg bg-[#2FA36B] px-2 py-1.5 text-[11px] font-extrabold text-white"
                  >
                    {angleMode}
                  </button>
                  {(['ENG', 'SCI', 'FIX'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setNotation(item)}
                      className={`min-w-11 rounded-lg px-2 py-1.5 text-[11px] font-extrabold text-white ${
                        notation === item ? 'bg-[#4BD396]' : 'bg-[#2FA36B]'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setFixDigits((v) => (v >= 8 ? 0 : v + 1))}
                    className="min-w-11 rounded-lg bg-[#1E7A4F] px-2 py-1.5 text-[11px] font-extrabold text-white"
                  >
                    {toFa(String(fixDigits))}
                  </button>
                </div>
                <div className="min-h-24 text-right" dir="ltr">
                  <div className="break-all text-xl text-[#8FB3D9]">{expression ? pretty(expression) : toFa('0')}</div>
                  <div className={`mt-1.5 truncate text-3xl font-extrabold tabular-nums ${result === null ? 'text-[#5FE3A1]/55' : 'text-[#5FE3A1]'}`}>
                    {shown ? `= ${toFa(shown)}` : ' '}
                  </div>
                  {error && <div className="mt-2 text-xs text-[#FFB4AB]">{error}</div>}
                </div>
              </div>

              <div className="space-y-2">
                {FUNCTION_ROWS.map((row, index) => (
                  <div key={index} className="grid grid-cols-4 gap-2">
                    {row.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => appendKey(key)}
                        className="h-10 rounded-xl border border-[#D3E4FA] bg-[#E7F1FF] text-xs font-bold text-[#0B3B6F] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-200"
                        dir="ltr"
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {KEYPAD_ROWS.map((row, index) => (
                  <div key={index} className="grid grid-cols-4 gap-2">
                    {row.map((key) => {
                      const isClear = key === 'C';
                      const isDel = key === 'DEL';
                      const isOperator = ['÷', '×', '−', '+'].includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => pressKey(key)}
                          aria-label={isDel ? 'حذف' : key}
                          className={`flex h-14 items-center justify-center rounded-2xl border text-2xl font-extrabold transition active:scale-95 ${
                            isOperator
                              ? 'border-[#278F5D] bg-[#2FA36B] text-white'
                              : isClear
                                ? 'border-[#FFD0D0] bg-[#FFE5E5] text-[#D32F2F]'
                                : isDel
                                  ? 'border-[#E3EAF2] bg-[#EEF2F7] text-[#43536A]'
                                  : key === '%'
                                    ? 'border-[#DDE4EC] bg-[#E9EDF3] text-[#3A4A5E]'
                                    : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
                          }`}
                        >
                          {isDel ? <Delete className="size-6" /> : key}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={calculate}
                className="h-14 w-full rounded-2xl bg-[#1E9E63] text-lg font-extrabold text-white transition hover:bg-[#178552]"
              >
                = محاسبه
              </button>

              <div className="pt-2">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                    <History className="size-4 text-emerald-600" /> محاسبات اخیر
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistory(loadHistory())}
                    className="flex items-center gap-1 text-[11px] font-bold text-sky-600"
                  >
                    <RefreshCw className="size-3.5" /> بروزرسانی
                  </button>
                </div>
                {history.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400">تاریخچه‌ای ثبت نشده است</p>
                ) : (
                  history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setExpression(item.expression);
                        setResult(item.result);
                        setError('');
                      }}
                      className="mb-2 flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-left dark:border-slate-700 dark:bg-slate-800"
                    >
                      <span className="flex-1 truncate text-xs text-slate-500" dir="ltr">{pretty(item.expression)}</span>
                      <span className="text-base font-extrabold text-emerald-600">{item.result}</span>
                    </button>
                  ))
                )}
                <p className="mt-1 text-center text-[10px] text-slate-400">تاریخچه روی همین دستگاه ذخیره می‌شود.</p>
              </div>
            </>
          )}

          {tab === 'Complex' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">محاسبات اعداد مختلط</h3>
              <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">نمونه ورودی: 3+4i یا 5∠30°</p>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                عدد اول
                <input value={complexA} onChange={(e) => setComplexA(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-base dark:border-slate-700 dark:bg-slate-900 dark:text-white" dir="ltr" />
              </label>
              <div>
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">عملگر</span>
                <div className="mt-1 grid grid-cols-4 gap-2">
                  {['+', '−', '×', '÷'].map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setComplexOp(op)}
                      className={`rounded-xl border py-3 text-xl font-extrabold ${
                        complexOp === op
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {op}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                عدد دوم
                <input value={complexB} onChange={(e) => setComplexB(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-base dark:border-slate-700 dark:bg-slate-900 dark:text-white" dir="ltr" />
              </label>
              <button type="button" onClick={runComplex} className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-extrabold text-slate-950">
                محاسبه
              </button>
              {complexResult && <p className="text-center text-lg font-extrabold text-emerald-600" dir="ltr">نتیجه: {complexResult}</p>}
              {complexError && <p className="text-center text-xs text-red-600">{complexError}</p>}
            </div>
          )}

          {tab === 'Convert' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">تبدیل واحدها</h3>
              <div>
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">گروه کمیت</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {CONVERSIONS.map((item, index) => (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => {
                        setConversionIndex(index);
                        setFromUnit(0);
                        setToUnit(Math.min(1, item.units.length - 1));
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        conversionIndex === index
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {item.category}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                مقدار
                <input value={conversionInput} onChange={(e) => setConversionInput(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-base dark:border-slate-700 dark:bg-slate-900 dark:text-white" dir="ltr" />
              </label>
              <div>
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">از واحد</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {group.units.map((unit, index) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setFromUnit(index)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        fromUnit === index ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50' : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">به واحد</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {group.units.map((unit, index) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setToUnit(index)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                        toUnit === index ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50' : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-center text-base font-extrabold text-emerald-600" dir="ltr">
                {conversion === null
                  ? 'مقدار ورودی معتبر نیست'
                  : `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 }).format(Number(fromFa(conversionInput)))} ${group.units[fromUnit]} = ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 }).format(Number(cleanNumber(conversion)))} ${group.units[toUnit]}`}
              </p>
            </div>
          )}

          {tab === 'Graph' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/50">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">نمودار توابع</h3>
              <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">متغیر x را در عبارت وارد کن؛ مانند sin(x) یا x^2.</p>
              {graphFunctions.map((item, index) => (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="size-3 rounded" style={{ backgroundColor: item.color }} />
                  <input
                    value={item.expression}
                    onChange={(e) =>
                      setGraphFunctions((list) => list.map((entry) => (entry.id === item.id ? { ...entry, expression: e.target.value } : entry)))
                    }
                    aria-label={`تابع ${index + 1}`}
                    placeholder={`تابع ${index + 1}`}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setGraphFunctions((list) => list.filter((entry) => entry.id !== item.id))}
                    disabled={graphFunctions.length <= 1}
                    aria-label={`حذف تابع ${index + 1}`}
                    className="flex size-9 items-center justify-center rounded-xl text-slate-500 disabled:opacity-30"
                  >
                    <Delete className="size-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setGraphFunctions((list) =>
                    list.length >= GRAPH_COLORS.length ? list : [...list, { id: `g${Date.now()}`, expression: '', color: GRAPH_COLORS[list.length] }]
                  )
                }
                disabled={graphFunctions.length >= GRAPH_COLORS.length}
                className="w-full rounded-xl border border-dashed border-slate-300 py-2 text-xs font-extrabold text-sky-600 disabled:opacity-40 dark:border-slate-600"
              >
                افزودن تابع
              </button>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                بازه مثبت و منفی محور x
                <input value={graphRange} onChange={(e) => setGraphRange(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-base dark:border-slate-700 dark:bg-slate-900 dark:text-white" dir="ltr" />
              </label>
              <button type="button" onClick={runGraph} className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-extrabold text-slate-950">
                رسم نمودار
              </button>
              {graphError && <p className="text-center text-xs text-red-600">{graphError}</p>}
              {graphSeries.list?.length > 0 && (
                <>
                  <div className="h-48 w-full rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={graphSeries.data} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                        <XAxis dataKey="x" tick={{ fontSize: 10 }} tickFormatter={(v) => Number(v).toFixed(0)} />
                        <YAxis tick={{ fontSize: 10 }} width={40} />
                        {graphSeries.list.map((item) => (
                          <Line key={item.id} type="monotone" dataKey={item.id} stroke={item.color} dot={false} strokeWidth={2} isAnimationActive={false} />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1">
                    {graphSeries.list.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 text-xs text-slate-500" dir="ltr">
                        <span className="size-3 rounded" style={{ backgroundColor: item.color }} />
                        y = {item.expression}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen(false)}
          className="flex items-center justify-center gap-1 border-t border-slate-200 py-2 text-xs font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400"
        >
          <ChevronDown className="size-4" /> بستن
        </button>
      </div>
    </div>
  );
}
