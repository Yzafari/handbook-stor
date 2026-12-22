import React, { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line, Polyline } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight, Delete } from 'lucide-react-native';
import { evaluateExpression, formatCalculatorResult } from '../core/calculations/expression';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi, NAVY, type Ui } from '../core/theme/gridhandUi';

type Tab = 'Calc' | 'Complex' | 'Convert' | 'Graph';
const TAB_LABELS: Record<Tab, string> = { Graph: 'نمودار', Convert: 'تبدیل واحد', Complex: 'مختلط', Calc: 'محاسبه' };
const TAB_ORDER: Tab[] = ['Graph', 'Convert', 'Complex', 'Calc'];

type Complex = { re: number; im: number };

type GraphFunction = { id: string; expression: string; color: string };
type GraphSeries = { id: string; expression: string; color: string; values: number[] };

const GRAPH_COLORS = ['#18D68C', '#3B9EFF', '#FFC21A', '#FF7A9A', '#B79CFF'];
const GRAPH_SAMPLES = 120;

/** Scientific keys: eight columns, two rows, in the order shown on screen. */
const FUNCTION_ROWS = [
  ['sin(', 'cos(', 'tan(', 'sqrt(', 'asin(', 'acos(', 'atan(', 'log('],
  ['ln(', 'abs(', 'pi', 'e', '^', '*', '/', '−'],
];

/**
 * Main keypad. Digits and operators keep their natural left-to-right order:
 * the app root pins Yoga to LTR, so no extra reversing is needed on a Persian
 * device. `,` is the decimal key and inserts a dot into the expression.
 */
const KEYPAD_ROWS = [
  ['C', 'DEL', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['(', '0', ',', ')'],
];

const KEY_TO_EXPRESSION: Record<string, string> = {
  '×': '*',
  '÷': '/',
  '−': '-',
  ',': '.',
};

/**
 * Four equal columns on every keypad row. Each key takes a fixed percentage of
 * its row and `justifyContent: 'space-between'` spreads the three gaps, so the
 * layout never depends on flex-grow or `gap` support. On some Android builds a
 * flex row with `gap` shrank the keys and drew their digits on top of each other.
 */
const KEY_WIDTH = '23.5%' as const;
/** Eight scientific keys per row; space-between spreads the seven gaps. */
const FUNCTION_KEY_WIDTH = '11.6%' as const;
const KEY_GAP = 8;

/**
 * Android ignores `writingDirection` on Text. Isolating a number in Unicode
 * LTR marks keeps Persian digits and operators in their typed order on RTL
 * devices, so "12+3" never flips to "3+12".
 */
const ltrIsolate = (text: string) => `\u2066${text}\u2069`;

/** Persian <-> English number display for inputs and expressions. */
const fromFa = (value: string) => value.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

const toFa = (v: string) =>
  v.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).replace(/\./g, '٫');

const pretty = (v: string) =>
  toFa(v.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−'));

const cleanNumber = (n: number) =>
  Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(12));

const formatComplex = ({ re, im }: Complex) => {
  const a = cleanNumber(re);
  const b = cleanNumber(im);
  if (b === 0) return String(a);
  if (a === 0) return `${b}i`;
  return `${a}${b < 0 ? '' : '+'}${b}i`;
};

function parseComplex(value: string): Complex {
  const input = value.replace(/\s/g, '').replace(/−/g, '-');
  if (!input) throw new Error('مقدار مختلط را وارد کنید');

  const polar = /^([+-]?(?:\d+\.?\d*|\.\d+))∠([+-]?(?:\d+\.?\d*|\.\d+))(?:°)?$/.exec(input);
  if (polar) {
    const radius = Number(polar[1]);
    const angle = Number(polar[2]) * Math.PI / 180;
    return { re: radius * Math.cos(angle), im: radius * Math.sin(angle) };
  }

  const rectangular = /^([+-]?(?:\d+\.?\d*|\.\d+))?([+-](?:\d+\.?\d*|\.\d+))?i$/.exec(input);
  if (rectangular) {
    const real = rectangular[1] ? Number(rectangular[1]) : 0;
    const imaginaryPart = rectangular[2] || '+1';
    return { re: real, im: imaginaryPart === '+' ? 1 : imaginaryPart === '-' ? -1 : Number(imaginaryPart) };
  }

  const real = Number(input);
  if (!Number.isFinite(real)) throw new Error('فرمت عدد مختلط معتبر نیست');
  return { re: real, im: 0 };
}

function calculateComplex(a: Complex, b: Complex, operation: string): Complex {
  let result: Complex;

  if (operation === '+') result = { re: a.re + b.re, im: a.im + b.im };
  else if (operation === '−') result = { re: a.re - b.re, im: a.im - b.im };
  else if (operation === '×') {
    result = { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
  } else if (operation === '÷') {
    const denominator = b.re * b.re + b.im * b.im;
    if (denominator === 0) throw new Error('تقسیم بر صفر مجاز نیست');
    result = {
      re: (a.re * b.re + a.im * b.im) / denominator,
      im: (a.im * b.re - a.re * b.im) / denominator,
    };
  } else {
    throw new Error('عملگر مختلط معتبر نیست');
  }

  if (!Number.isFinite(result.re) || !Number.isFinite(result.im)) {
    throw new Error('نتیجه خارج از دامنه مجاز است');
  }
  return { re: cleanNumber(result.re), im: cleanNumber(result.im) };
}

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

const formatValue = (value: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 }).format(cleanNumber(value));

export default function CalculatorScreen(props?: { onClose?: () => void }) {
  const onClose = props?.onClose;
  const router = useRouter();
  const { t } = useAppSettings();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const s = useMemo(() => createStyles(ui, rowDirection, textAlign, isDark), [ui, rowDirection, textAlign, isDark]);

  const [tab, setTab] = useState<Tab>('Calc');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [angleMode, setAngleMode] = useState<'DEG' | 'RAD'>('DEG');
  const [notation, setNotation] = useState<'ENG' | 'SCI' | 'FIX'>('ENG');
  const [fixDigits, setFixDigits] = useState(2);

  // Key rows are pinned LTR on native so digits keep the order 7 8 9 even when
  // the language is Persian. The app root already sets LTR; this keeps the
  // calculator independent of the surrounding screen.
  const ltrRow = Platform.OS === 'web' ? null : ({ direction: 'ltr' as const });

  const [complexA, setComplexA] = useState('3+4i');
  const [complexB, setComplexB] = useState('1+2i');
  const [complexOperation, setComplexOperation] = useState('×');
  const [complexResult, setComplexResult] = useState('');

  const [conversionIndex, setConversionIndex] = useState(0);
  const [fromUnit, setFromUnit] = useState(0);
  const [toUnit, setToUnit] = useState(1);
  const [conversionInput, setConversionInput] = useState('1');

  const [graphFunctions, setGraphFunctions] = useState<GraphFunction[]>([
    { id: 'graph-1', expression: 'sin(x)', color: GRAPH_COLORS[0] },
  ]);
  const [graphRange, setGraphRange] = useState('10');
  const [graphSeries, setGraphSeries] = useState<GraphSeries[]>([]);
  const [graphError, setGraphError] = useState('');

  const formatDisplay = useCallback((value: number) => {
    if (!Number.isFinite(value)) return '—';
    if (notation === 'SCI') return value.toExponential(fixDigits);
    if (notation === 'FIX') return value.toFixed(fixDigits);
    return formatCalculatorResult(value);
  }, [notation, fixDigits]);

  const preparedExpression = useMemo(() => fromFa(expression), [expression]);

  const preview = useMemo(() => {
    if (!preparedExpression.trim()) return null;
    try { return formatDisplay(evaluateExpression(preparedExpression, { angleMode })); }
    catch { return null; }
  }, [preparedExpression, formatDisplay, angleMode]);

  /** Appends any key: scientific keys verbatim, keypad keys through the map. */
  const appendKey = (key: string) => {
    setError('');
    setResult(null);
    const mapped = KEY_TO_EXPRESSION[key] ?? key;
    setExpression(value => (value + mapped).slice(0, 120));
  };

  const pressKey = (key: string) => {
    setError('');
    setResult(null);

    if (key === 'C') {
      setExpression('');
      return;
    }
    if (key === 'DEL') {
      setExpression(value => value.slice(0, -1));
      return;
    }
    appendKey(key);
  };

  const calculate = () => {
    try {
      const value = evaluateExpression(preparedExpression, { angleMode });
      setResult(formatDisplay(value));
      setError('');
    } catch (e: any) {
      setResult(null);
      setError(e?.message || t('calculationFailed'));
    }
  };

  const calculateComplexResult = () => {
    try {
      const a = parseComplex(complexA);
      const b = parseComplex(complexB);
      const value = calculateComplex(a, b, complexOperation);
      setComplexResult(formatComplex(value));
      setError('');
    } catch (e: any) {
      setComplexResult('');
      setError(e?.message || 'محاسبه اعداد مختلط ناموفق بود');
    }
  };

  const conversion = useMemo(() => {
    const group = CONVERSIONS[conversionIndex];
    const value = Number(conversionInput);
    if (!Number.isFinite(value)) return null;
    return value * group.factors[fromUnit] / group.factors[toUnit];
  }, [conversionIndex, conversionInput, fromUnit, toUnit]);

  const runGraph = () => {
    try {
      const range = Number(graphRange);
      if (!Number.isFinite(range) || range <= 0 || range > 100000) {
        throw new Error('بازه نمودار باید عددی مثبت باشد');
      }

      const active = graphFunctions.filter(item => item.expression.trim());
      if (!active.length) throw new Error('حداقل یک تابع برای رسم وارد کنید');

      const series = active.map(item => {
        const values: number[] = [];
        for (let i = 0; i <= GRAPH_SAMPLES; i++) {
          const x = -range + (2 * range * i / GRAPH_SAMPLES);
          const formula = item.expression.replace(/\bx\b/gi, `(${x})`);
          const value = evaluateExpression(fromFa(formula), { angleMode });
          if (!Number.isFinite(value)) {
            throw new Error(`تابع ${item.expression.trim()} در این بازه مقدار نامعتبر دارد`);
          }
          values.push(value);
        }
        return { id: item.id, expression: item.expression.trim(), color: item.color, values };
      });

      setGraphSeries(series);
      setGraphError('');
    } catch (e: any) {
      setGraphSeries([]);
      setGraphError(e?.message || 'رسم نمودار ناموفق بود');
    }
  };

  const shown = result ?? preview;
  const conversionGroup = CONVERSIONS[conversionIndex];

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Text style={s.heading}>{t('calculator')}</Text>
        <Pressable style={s.backBtn} onPress={() => (onClose ? onClose() : router.back())} accessibilityRole="button" accessibilityLabel={t('back')} hitSlop={8}>
          <ChevronRight size={20} color={ui.text} />
        </Pressable>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={[s.content, tab === 'Calc' && s.calcContent]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={s.tabs}>
          {TAB_ORDER.map(item => (
                          <Pressable key={item} onPress={() => { setTab(item); setError(''); }} style={[s.tab, tab === item && s.tabActive]}
              accessibilityRole="tab" accessibilityState={{ selected: tab === item }}>
              <Text style={[s.tabText, tab === item && s.tabTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} allowFontScaling={false}>{TAB_LABELS[item]}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'Calc' && (
          <>
            <LinearGradient colors={NAVY} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.display}>
              <View style={s.settingsRow}>
                <Pressable onPress={() => setAngleMode(value => value === 'DEG' ? 'RAD' : 'DEG')} style={s.settingPill}>
                  <Text style={s.settingText}>{angleMode}</Text>
                </Pressable>
                {(['ENG', 'SCI', 'FIX'] as const).map(item => (
                  <Pressable key={item} onPress={() => setNotation(item)} style={[s.settingPill, notation === item && s.settingSelected]}>
                    <Text style={s.settingText}>{item}</Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => setFixDigits(value => value >= 8 ? 0 : value + 1)} style={[s.settingPill, s.settingDigits]}>
                  <Text style={s.settingText}>{toFa(String(fixDigits))}</Text>
                </Pressable>
              </View>

              <View style={s.displayBody}>
                <Text style={s.expression} numberOfLines={2} allowFontScaling={false}>
                  {ltrIsolate(expression ? pretty(expression) : toFa('0'))}
                </Text>
                <Text style={[s.result, result === null && s.resultPreview]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} allowFontScaling={false}>
                  {shown ? ltrIsolate(`= ${toFa(shown)}`) : ' '}
                </Text>
                {!!error && <Text style={s.error} numberOfLines={2}>{error}</Text>}
              </View>
            </LinearGradient>

            <View style={s.gridWrap}>
              <View style={s.keypadPanel}>
              <View style={s.functionRows}>
                {FUNCTION_ROWS.map((row, index) => (
                  <View key={index} style={[s.functionRow, ltrRow]}>
                    {row.map(key => (
                      <Pressable key={key} onPress={() => appendKey(key)}
                        accessibilityRole="button" accessibilityLabel={key}
                        style={s.functionKey}>
                        <Text style={s.functionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} allowFontScaling={false}>
                          {key}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ))}
              </View>

              <View style={s.keypad}>
                {KEYPAD_ROWS.map((row, index) => (
                  <View key={index} style={[s.keyRow, ltrRow]}>
                    {row.map(key => {
                      const isClear = key === 'C';
                      const isDel = key === 'DEL';
                      const isPercent = key === '%';
                      const isOperator = key === '÷' || key === '×' || key === '−' || key === '+';
                      return (
                        <Pressable key={key} onPress={() => pressKey(key)}
                          accessibilityRole="button"
                          accessibilityLabel={isDel ? 'delete' : key}
                          style={({ pressed }) => [
                            s.key,
                            isOperator && s.keyOp,
                            isClear && s.keyClear,
                            isDel && s.keyDel,
                            isPercent && s.keyPercent,
                            pressed && s.keyPressed,
                          ]}>
                          {isDel
                            ? <Delete size={22} color="#43536A" />
                            : (
                              <Text
                                style={[
                                  s.keyText,
                                  isOperator && s.keyTextOp,
                                  isClear && s.keyTextClear,
                                  isPercent && s.keyTextPercent,
                                ]}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.7}
                                allowFontScaling={false}
                              >
                                {key}
                              </Text>
                            )}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
              </View>
            </View>

            <Pressable onPress={calculate} accessibilityRole="button" accessibilityLabel={t('calculate')}
              style={({ pressed }) => [s.equals, pressed && s.keyPressed]}>
              <Text style={s.equalsText} numberOfLines={1} allowFontScaling={false}>= {t('calculate')}</Text>
            </Pressable>
          </>
        )}

        {tab === 'Complex' && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>محاسبات اعداد مختلط</Text>
            <Text style={s.help}>نمونه ورودی: 3+4i یا 5∠30°</Text>
            <Text style={s.fieldLabel}>عدد اول</Text>
            <TextInput value={complexA} onChangeText={setComplexA} style={s.input} autoCapitalize="none" />
            <Text style={s.fieldLabel}>عملگر</Text>
            <View style={s.operationRow}>
              {['+', '−', '×', '÷'].map(op => (
                <Pressable key={op} onPress={() => setComplexOperation(op)} style={[s.operationButton, complexOperation === op && s.operationSelected]}>
                  <Text style={s.operationText}>{op}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.fieldLabel}>عدد دوم</Text>
            <TextInput value={complexB} onChangeText={setComplexB} style={s.input} autoCapitalize="none" />
            <Pressable onPress={calculateComplexResult} style={s.primaryButton}>
              <Text style={s.primaryText}>محاسبه</Text>
            </Pressable>
            {!!complexResult && <Text style={s.output}>نتیجه: {complexResult}</Text>}
            {!!error && <Text style={s.errorPlain}>{error}</Text>}
          </View>
        )}

        {tab === 'Convert' && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>تبدیل واحدها</Text>
            <Text style={s.fieldLabel}>گروه کمیت</Text>
            <View style={s.wrapRow}>
              {CONVERSIONS.map((item, index) => (
                <Pressable key={item.category} onPress={() => {
                  setConversionIndex(index);
                  setFromUnit(0);
                  setToUnit(Math.min(1, item.units.length - 1));
                }} style={[s.chip, conversionIndex === index && s.chipActive]}>
                  <Text style={[s.chipText, conversionIndex === index && s.chipTextActive]}>{item.category}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.fieldLabel}>مقدار</Text>
            <TextInput value={conversionInput} onChangeText={setConversionInput} keyboardType="decimal-pad" style={[s.input, s.convertInput]} />
            <Text style={s.fieldLabel}>از واحد</Text>
            <View style={s.wrapRow}>
              {conversionGroup.units.map((unit, index) => (
                <Pressable key={unit} onPress={() => setFromUnit(index)} style={[s.chip, fromUnit === index && s.chipActive]}>
                  <Text style={[s.chipText, fromUnit === index && s.chipTextActive]}>{unit}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.fieldLabel}>به واحد</Text>
            <View style={s.wrapRow}>
              {conversionGroup.units.map((unit, index) => (
                <Pressable key={unit} onPress={() => setToUnit(index)} style={[s.chip, toUnit === index && s.chipActive]}>
                  <Text style={[s.chipText, toUnit === index && s.chipTextActive]}>{unit}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[s.output, s.convertOutput]}>
              {conversion === null ? 'مقدار ورودی معتبر نیست' : `${formatValue(Number(conversionInput))} ${conversionGroup.units[fromUnit]} = ${formatValue(conversion)} ${conversionGroup.units[toUnit]}`}
            </Text>
          </View>
        )}

        {tab === 'Graph' && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>نمودار توابع</Text>
            <Text style={s.help}>
              متغیر x را در عبارت وارد کنید؛ مانند sin(x) یا x^2. هر تعداد تابع (تا پنج) روی همان بازه رسم می‌شود.
            </Text>

            {graphFunctions.map((item, index) => (
              <View key={item.id} style={s.graphRow}>
                <View style={[s.graphSwatch, { backgroundColor: item.color }]} />
                <TextInput
                  value={item.expression}
                  onChangeText={value =>
                    setGraphFunctions(list =>
                      list.map(entry => (entry.id === item.id ? { ...entry, expression: value } : entry))
                    )
                  }
                  style={[s.input, s.graphInput]}
                  autoCapitalize="none"
                  placeholder={`تابع ${index + 1}`}
                  accessibilityLabel={`تابع ${index + 1}`}
                />
                <Pressable
                  onPress={() => setGraphFunctions(list => list.filter(entry => entry.id !== item.id))}
                  disabled={graphFunctions.length <= 1}
                  style={[s.graphRemove, graphFunctions.length <= 1 && { opacity: 0.35 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`حذف تابع ${index + 1}`}
                >
                  <Delete size={18} color={ui.muted} />
                </Pressable>
              </View>
            ))}

            <Pressable
              onPress={() =>
                setGraphFunctions(list =>
                  list.length >= GRAPH_COLORS.length
                    ? list
                    : [...list, { id: `graph-${Date.now()}`, expression: '', color: GRAPH_COLORS[list.length] }]
                )
              }
              disabled={graphFunctions.length >= GRAPH_COLORS.length}
              style={[s.graphAdd, graphFunctions.length >= GRAPH_COLORS.length && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel="افزودن تابع"
            >
              <Text style={s.graphAddText}>افزودن تابع</Text>
            </Pressable>

            <Text style={s.fieldLabel}>بازه مثبت و منفی محور x</Text>
            <TextInput value={graphRange} onChangeText={setGraphRange} keyboardType="decimal-pad" style={s.input} />
            <Pressable onPress={runGraph} style={s.primaryButton}>
              <Text style={s.primaryText}>رسم نمودار</Text>
            </Pressable>
            {!!graphError && <Text style={s.errorPlain}>{graphError}</Text>}
            {graphSeries.length > 0 && (
              <>
                <GraphChart series={graphSeries} gridColor={ui.border} axisColor={ui.muted} background={ui.surfaceAlt} />
                <View style={s.legend}>
                  {graphSeries.map(item => (
                    <View key={item.id} style={s.legendRow}>
                      <View style={[s.graphSwatch, { backgroundColor: item.color }]} />
                      <Text style={s.legendLabel} numberOfLines={1}>y = {item.expression}</Text>
                    </View>
                  ))}
                </View>
                <Text style={s.help}>محور عمودی بر اساس کمینه و بیشینهٔ همهٔ توابع در همین بازه مقیاس‌بندی شده است.</Text>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Plots every drawn function of the graph tab against the shared x range. */
function GraphChart({ series, gridColor, axisColor, background }: {
  series: GraphSeries[];
  gridColor: string;
  axisColor: string;
  background: string;
}) {
  const [width, setWidth] = useState(320);
  const height = 190;
  const pad = 8;

  const values = series.flatMap(item => item.values).filter(Number.isFinite);
  const min = values.length ? Math.min(...values) : -1;
  const max = values.length ? Math.max(...values) : 1;
  const span = max - min || 1;
  const count = series[0]?.values.length ?? 0;

  const x = (index: number) => pad + (index / Math.max(count - 1, 1)) * (width - pad * 2);
  const y = (value: number) => pad + ((max - value) / span) * (height - pad * 2);
  const zeroY = min <= 0 && max >= 0 ? y(0) : null;

  return (
    <View
      onLayout={event => setWidth(Math.max(120, event.nativeEvent.layout.width))}
      style={{ height, marginTop: 12, borderRadius: 14, backgroundColor: background, borderWidth: 1, borderColor: gridColor, overflow: 'hidden' }}
    >
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
          const lineY = pad + ratio * (height - pad * 2);
          return (
            <Line key={ratio} x1={pad} y1={lineY} x2={width - pad} y2={lineY} stroke={gridColor} strokeWidth={0.7} />
          );
        })}
        <Line x1={width / 2} y1={pad} x2={width / 2} y2={height - pad} stroke={gridColor} strokeWidth={0.7} />
        {zeroY !== null ? (
          <Line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} stroke={axisColor} strokeWidth={1} />
        ) : null}
        {series.map(item => (
          <Polyline
            key={item.id}
            points={item.values.map((value, index) => `${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(' ')}
            fill="none"
            stroke={item.color}
            strokeWidth={2}
          />
        ))}
      </Svg>
    </View>
  );
}

const createStyles = (ui: Ui, row: 'row' | 'row-reverse', align: 'left' | 'right', isDark: boolean) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: ui.bg },
  header: { height: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  heading: { color: ui.text, fontSize: 18, fontWeight: '800' },
  backBtn: { position: 'absolute', right: 16, width: 40, height: 40, borderRadius: 13, backgroundColor: ui.surface, borderWidth: 1, borderColor: ui.border, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  // On the calculator tab the content grows to fill the screen so the display
  // takes the free space and the keypad sits at the bottom.
  calcContent: { flexGrow: 1, paddingBottom: 20 },
  tabs: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: 14 },
  tab: { width: KEY_WIDTH, minWidth: 0, minHeight: 44, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, backgroundColor: ui.surface, borderWidth: 1, borderColor: ui.border, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: ui.accentSoft, borderColor: ui.accent },
  tabText: { color: ui.muted, fontSize: 14, fontWeight: '700' },
  tabTextActive: { color: ui.accent },

  // Display: dark navy block with the small mode keys on top. It grows to
  // take the empty space above the keypad.
  display: { flex: 1, borderRadius: 22, padding: 18, minHeight: 170, borderWidth: 1, borderColor: '#16304F' },
  settingsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
  settingPill: { minWidth: 40, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: '#2FA36B', alignItems: 'center', justifyContent: 'center' },
  settingSelected: { backgroundColor: '#4BD396' },
  settingDigits: { backgroundColor: '#1E7A4F' },
  settingText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  displayBody: { flex: 1, alignSelf: 'stretch', justifyContent: 'flex-end' },
  expression: { color: '#8FB3D9', fontSize: 24, lineHeight: 34, textAlign: 'right', minHeight: 36, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  result: { color: '#5FE3A1', fontSize: 38, lineHeight: 50, fontWeight: '800', textAlign: 'right', alignSelf: 'stretch', marginTop: 6, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  resultPreview: { color: 'rgba(95,227,161,0.55)' },
  error: { color: '#FFB4AB', fontSize: 12, lineHeight: 18, marginTop: 8, textAlign: align },

  // Keypad grid: every row holds four fixed-width key columns with no
  // horizontal gap and no flex-grow, so keys can never shrink into each other.
  gridWrap: { marginTop: 14, alignSelf: 'stretch' },
  // Framed panel around both key groups so every key has a visible border.
  keypadPanel: { backgroundColor: isDark ? '#0B1C30' : '#E4EDF6', borderRadius: 20, borderWidth: 1, borderColor: ui.border, padding: 8 },

  // Scientific keys: eight compact keys per row, very light blue with dark blue text.
  functionRows: { gap: 6 },
  functionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'stretch' },
  functionKey: { width: FUNCTION_KEY_WIDTH, flexShrink: 0, height: 32, borderRadius: 9, backgroundColor: '#E7F1FF', borderWidth: 1, borderColor: '#B9D2F0', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 0 },
  functionText: { color: '#0B3B6F', fontSize: 10, fontWeight: '700', textAlign: 'center', writingDirection: 'ltr' },

  // Main keypad.
  keypad: { marginTop: 12, gap: KEY_GAP },
  keyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'stretch' },
  key: { width: KEY_WIDTH, flexShrink: 0, height: 56, borderRadius: 15, backgroundColor: ui.surface, borderWidth: 1.5, borderColor: isDark ? '#3A6699' : '#B9CCE0', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 0 },
  keyOp: { backgroundColor: '#2FA36B', borderColor: '#1E7A4F' },
  keyClear: { backgroundColor: '#FFE5E5', borderColor: '#F3B8B8' },
  keyDel: { backgroundColor: '#EEF2F7', borderColor: '#C9D6E4' },
  keyPercent: { backgroundColor: '#E9EDF3', borderColor: '#C4D0DE' },
  keyPressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  keyText: { color: ui.text, fontSize: 23, fontWeight: '800', textAlign: 'center', writingDirection: 'ltr' },
  keyTextOp: { color: '#FFFFFF', fontSize: 24 },
  keyTextClear: { color: '#D32F2F' },
  keyTextPercent: { color: '#3A4A5E' },
  equals: { height: 56, borderRadius: 15, backgroundColor: '#1E9E63', borderWidth: 1.5, borderColor: '#167A4C', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  equalsText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },

  panel: { backgroundColor: ui.surface, borderWidth: 1, borderColor: ui.border, borderRadius: 20, padding: 16, gap: 11 },
  panelTitle: { color: ui.text, fontSize: 17, fontWeight: '800', textAlign: align, marginBottom: 4 },
  help: { color: ui.muted, fontSize: 11, lineHeight: 18, textAlign: align },
  fieldLabel: { color: ui.text, fontSize: 12, fontWeight: '700', textAlign: align, marginTop: 5 },
  input: { color: ui.text, backgroundColor: ui.surfaceAlt, borderWidth: 1, borderColor: ui.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15, textAlign: 'left' },
  convertInput: { fontSize: 17 },
  convertOutput: { fontSize: 18 },
  operationRow: { flexDirection: 'row', gap: 8 },
  operationButton: { flex: 1, padding: 12, borderRadius: 11, backgroundColor: ui.surfaceAlt, alignItems: 'center' },
  operationSelected: { backgroundColor: ui.accentSoft, borderWidth: 1, borderColor: ui.accent },
  operationText: { color: ui.text, fontSize: 20, fontWeight: '800' },
  primaryButton: { backgroundColor: ui.accent, borderRadius: 13, padding: 14, alignItems: 'center', marginTop: 8 },
  primaryText: { color: '#04140E', fontSize: 14, fontWeight: '800' },
  output: { color: ui.accent, fontSize: 16, fontWeight: '800', textAlign: 'center', marginTop: 10 },
  errorPlain: { color: ui.danger, fontSize: 12, textAlign: align, marginTop: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: ui.surfaceAlt, borderWidth: 1, borderColor: ui.border },
  chipActive: { backgroundColor: ui.accentSoft, borderColor: ui.accent },
  chipText: { color: ui.muted, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: ui.accent },
  graphRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  graphSwatch: { width: 12, height: 12, borderRadius: 3 },
  graphInput: { flex: 1 },
  graphRemove: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  graphAdd: { borderRadius: 11, borderWidth: 1, borderStyle: 'dashed', borderColor: ui.border, paddingVertical: 9, alignItems: 'center' },
  graphAddText: { color: ui.blue, fontSize: 11, fontWeight: '800' },
  legend: { gap: 4, marginTop: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendLabel: { flex: 1, color: ui.muted, fontSize: 11, textAlign: 'left', writingDirection: 'ltr' },
});
