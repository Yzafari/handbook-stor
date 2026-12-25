import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Printer, Table, Zap } from 'lucide-react-native';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { NumericField } from '../../../components/NumericField';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { StatusPill, type PillTone } from '../../../components/StatusPill';
import { AnimatedDiagramFrame } from '../../../components/AnimatedDiagram';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import type { ReportStatus } from '../../../utils/reportHtml';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS,
  NETWORK_DEFAULTS,
  POLES,
  POLE_KEYS,
  POLE_TYPE_LABELS,
  UTILIZATION_LABELS,
  buildPoleMechanicalCsv,
  calculatePoleMechanics,
  classifyClearance,
  classifySpan,
  classifyUtilization,
  classifyWind,
  findMaxSpan,
  type ConductorKey,
  type NetworkLevel,
  type PoleKey,
  type PoleType,
  type UtilizationLevel,
} from '../../../services/pole-mechanical.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import { PoleSchematic } from './PoleSchematic';
import { useTheme } from '../../../../../core/theme/ThemeContext';

const NETWORK_OPTIONS: { label: string; value: NetworkLevel }[] = [
  { label: 'فشار ضعیف (۰٫۴ kV)', value: 'LV' },
  { label: 'فشار متوسط (۲۰ kV)', value: 'MV' },
];

const POLE_TYPE_OPTIONS: { label: string; value: PoleType }[] = [
  { label: 'عبوری', value: 'susp' },
  { label: 'زاویه', value: 'angle' },
  { label: 'انتهایی', value: 'dead' },
];

const TONES: Record<UtilizationLevel, PillTone> = {
  0: 'good',
  1: 'warn',
  2: 'bad',
  3: 'broken',
};

const REPORT_STATUS: Record<UtilizationLevel, ReportStatus> = {
  0: 'ok',
  1: 'warn',
  2: 'bad',
  3: 'bad',
};

type DetailRow = {
  no: string;
  title: string;
  primary: string;
  details: string[];
  level: UtilizationLevel;
};

export default function PoleMechanicalScreen() {
  const router = useRouter();
  const { isDark } = useTheme();

  const [network, setNetwork] = useState<NetworkLevel>('LV');
  const [conductorKey, setConductorKey] = useState<ConductorKey>(NETWORK_DEFAULTS.LV.conductorKey);
  const [poleKey, setPoleKey] = useState<PoleKey>(NETWORK_DEFAULTS.LV.poleKey);
  const [poleType, setPoleType] = useState<PoleType>('susp');
  const [span, setSpan] = useState<string>(String(NETWORK_DEFAULTS.LV.span));
  const [windSpeed, setWindSpeed] = useState<string>('25');
  const [temperature, setTemperature] = useState<string>('15');
  const [lineAngle, setLineAngle] = useState<string>('0');
  const [animated, setAnimated] = useState(true);
  const [printing, setPrinting] = useState(false);
  const { csvBusy, exportCsv } = useCsvExport();

  const changeNetwork = (value: NetworkLevel) => {
    const defaults = NETWORK_DEFAULTS[value];
    setNetwork(value);
    setConductorKey(defaults.conductorKey);
    setPoleKey(defaults.poleKey);
    setSpan(String(defaults.span));
  };

  const spanValue = parseNumber(span);
  const windValue = parseNumber(windSpeed);
  const temperatureValue = parseNumber(temperature);
  const angleValue = parseNumber(lineAngle);

  const inputsValid =
    spanValue !== null &&
    spanValue > 0 &&
    windValue !== null &&
    windValue >= 0 &&
    temperatureValue !== null &&
    angleValue !== null;

  const input = inputsValid
    ? {
        network,
        conductorKey,
        poleKey,
        poleType,
        span: spanValue,
        windSpeed: windValue,
        temperature: temperatureValue,
        lineAngle: angleValue,
      }
    : null;

  let result = null;
  let maxSpan = 0;
  let inputError = '';

  if (input) {
    try {
      result = calculatePoleMechanics(input);
      maxSpan = findMaxSpan(input);
    } catch (error) {
      result = null;
      inputError = error instanceof Error ? error.message : 'محاسبه انجام نشد.';
    }
  }

  const rows: DetailRow[] = result
    ? [
        {
          no: '۴۶',
          title: 'کشش هادی',
          primary: `${formatNumber(result.tension, 0)} daN`,
          details: [
            `${formatNumber((result.tension / result.conductor.uts) * 100, 0)}٪ بار گسیختگی (${result.conductor.uts} daN)`,
            `کشش مبنا (EDS، ۲۰٪ در ۱۵°C): ${formatNumber(result.baseTension, 0)} daN`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
        {
          no: '۴۷',
          title: 'فلش (Sag)',
          primary: `${formatNumber(result.sag, 2)} m`,
          details: [
            `فلش حداکثر (۵۰°C بدون باد): ${formatNumber(result.maxSag, 2)} m`,
            `ارتفاع هادی از زمین: ${formatNumber(result.clearance, 2)} m (حداقل ${result.minClearance} m)`,
          ],
          level: classifyClearance(result.clearance, result.minClearance),
        },
        {
          no: '۴۸',
          title: 'فاصله پایه‌ها',
          primary: `حداکثر ${maxSpan >= 300 ? 'بیش از ۳۰۰' : formatNumber(maxSpan, 0)} m`,
          details: [`اسپن فعلی: ${formatNumber(spanValue ?? 0, 0)} m`],
          level: classifySpan(spanValue ?? 0, maxSpan),
        },
        {
          no: '۴۹',
          title: 'بار وارد بر پایه',
          primary: `${formatNumber(result.equivalentTipLoad, 0)} از ${result.pole.strength} daN`,
          details: [
            `بار قائم هادی‌ها: ${formatNumber(result.verticalLoad, 0)} daN`,
            `بار عرضی ${formatNumber(result.transverseLoad, 0)} — طولی ${formatNumber(result.longitudinalLoad, 0)} daN`,
            `گشتاور پا: ${formatNumber(result.moment, 0)} daN·m (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۰',
          title: 'نیروی باد',
          primary: `${formatNumber(result.windPressure, 1)} daN/m²`,
          details: [
            `سرعت معادل: ${formatNumber((windValue ?? 0) * 3.6, 0)} km/h`,
            `باد روی هر متر هادی: ${formatNumber(result.windPerMetre, 2)} daN/m`,
            `باد هر هادی ${formatNumber(result.windLoad, 0)} — روی بدنه پایه ${formatNumber(result.poleWindLoad, 0)} daN`,
          ],
          level: classifyWind(windValue ?? 0),
        },
        {
          no: '۵۱',
          title: 'بارگذاری متقاطع',
          primary: `${formatNumber(result.moment, 0)} daN·m`,
          details: [
            `نوع پایه: ${POLE_TYPE_LABELS[poleType]}${
              poleType === 'angle'
                ? ` (زاویه ${formatNumber(angleValue ?? 0, 0)}° ← ${formatNumber(result.angleLoad * result.conductor.circuits, 0)} daN)`
                : ''
            }`,
            `گشتاور عرضی ${formatNumber(result.transverseMoment, 0)} + طولی ${formatNumber(result.longitudinalMoment, 0)} daN·m`,
            `بار معادل نوک: ${formatNumber(result.equivalentTipLoad, 0)} daN (${formatNumber(result.utilization * 100, 0)}٪)`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۲',
          title: 'تنش هادی',
          primary: `${formatNumber(result.stress, 2)} daN/mm²`,
          details: [
            `تنش مجاز (۵۰٪ UTS): ${formatNumber(result.allowableStress, 2)} daN/mm²`,
            `نسبت: ${formatNumber(result.stressRatio * 100, 0)}٪`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
      ]
    : [];

  const handleCsv = () => {
    if (!input || !result) return;

    const currentInput = input;
    const currentResult = result;
    void exportCsv('pole-mechanical', (stamp) =>
      buildPoleMechanicalCsv(currentInput, currentResult, maxSpan, {
        title: 'گزارش بررسی مکانیکی پایه‌های شبکه',
        generatedAt: stamp,
      })
    );
  };

  const handlePrint = async () => {
    if (!result) return;

    setPrinting(true);

    try {
      await printToolReport({
        title: 'بررسی مکانیکی پایه‌های شبکه',
        subtitle: `${network === 'LV' ? 'فشار ضعیف' : 'فشار متوسط'} · ${result.conductor.name} · ${result.pole.name}`,
        sections: [
          {
            title: 'پارامترهای ورودی',
            rows: [
              { label: 'نوع شبکه', value: network === 'LV' ? 'فشار ضعیف (۰٫۴ kV)' : 'فشار متوسط (۲۰ kV)' },
              { label: 'هادی', value: result.conductor.name },
              { label: 'پایه', value: result.pole.name },
              { label: 'نوع پایه', value: POLE_TYPE_LABELS[poleType] },
              { label: 'طول اسپن', value: `${formatNumber(spanValue ?? 0, 0)} m` },
              { label: 'سرعت باد', value: `${formatNumber(windValue ?? 0, 0)} m/s` },
              { label: 'دمای هوا', value: `${formatNumber(temperatureValue ?? 0, 0)} °C` },
              { label: 'زاویه انحراف خط', value: `${formatNumber(angleValue ?? 0, 0)}°` },
            ],
          },
          ...rows.map((row) => ({
            title: `ردیف ${row.no} — ${row.title}`,
            note: row.details.join(' · '),
            rows: [
              { label: 'نتیجه', value: row.primary, status: REPORT_STATUS[row.level] },
            ],
          })),
          {
            title: 'حداکثر اسپن مجاز',
            rows: [
              {
                label: 'اسپن مجاز در این شرایط',
                value: maxSpan >= 300 ? 'بیش از ۳۰۰ m' : `${formatNumber(maxSpan, 0)} m`,
                status: REPORT_STATUS[classifySpan(spanValue ?? 0, maxSpan)],
              },
            ],
          },
        ],
        notes: [
          'کشش مبنا در ۲۰٪ بار گسیختگی و دمای ۱۵ درجه، معادله حالت هادی و ضریب پسا ۱٫۰ برای هادی و ۰٫۸ برای پایه به کار رفته است.',
          'مقادیر هادی و پایه نمونه‌اند و باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند.',
        ],
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در ساخت PDF', message);
    } finally {
      setPrinting(false);
    }
  };

  const conductorOptions = CONDUCTOR_KEYS.filter(
    (key) => CONDUCTORS[key].network === network
  ).map((key) => ({ label: CONDUCTORS[key].name, value: key }));

  const poleOptions = POLE_KEYS.map((key) => ({ label: POLES[key].name, value: key }));

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
        <TouchableOpacity
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          onPress={() => router.back()}
          className="h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
        >
          <ArrowRight size={20} color={isDark ? '#E5E7EB' : '#111827'} />
        </TouchableOpacity>

        <Text className="text-xl font-bold text-gray-900 dark:text-white">
          بررسی مکانیکی پایه‌ها
        </Text>

        <View className="h-10 w-10" />
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-5 pb-10"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm leading-6 text-gray-500 dark:text-gray-400">
            محاسبات ردیف ۴۶ تا ۵۲ (کشش، فلش، فاصله پایه‌ها، بار پایه، باد، بارگذاری متقاطع و تنش
            هادی) به‌صورت زنده با تغییر ورودی‌ها به‌روز می‌شود.
          </Text>

          {result ? (
            <AnimatedDiagramFrame
              variant="wind"
              animated={animated}
              windSpeed={windValue ?? 0}
            >
              <PoleSchematic
                result={result}
                span={spanValue ?? 0}
                isAnglePole={poleType === 'angle'}
              />
            </AnimatedDiagramFrame>
          ) : (
            <View className="items-center rounded-2xl border border-dashed border-gray-300 px-4 py-10 dark:border-gray-700">
              <Text
                className={
                  inputError
                    ? 'text-center text-base leading-7 text-red-600 dark:text-red-400'
                    : 'text-base text-gray-500 dark:text-gray-400'
                }
              >
                {inputError || 'برای مشاهده شماتیک، اسپن، باد و دما را عددی وارد کنید.'}
              </Text>
            </View>
          )}

          {result ? (
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="text-[11px] text-gray-500 dark:text-gray-400">وضعیت:</Text>
                <StatusPill
                  label={`پایه ${UTILIZATION_LABELS[classifyUtilization(result.utilization)]}`}
                  tone={TONES[classifyUtilization(result.utilization)]}
                />
                <StatusPill
                  label={`هادی ${UTILIZATION_LABELS[classifyUtilization(result.stressRatio)]}`}
                  tone={TONES[classifyUtilization(result.stressRatio)]}
                />
                <StatusPill
                  label="فاصله از زمین"
                  tone={TONES[classifyClearance(result.clearance, result.minClearance)]}
                />
                <StatusPill
                  label="اسپن"
                  tone={TONES[classifySpan(spanValue ?? 0, maxSpan)]}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={animated ? 'توقف انیمیشن' : 'پخش انیمیشن'}
                onPress={() => setAnimated((previous) => !previous)}
                className="rounded-lg bg-gray-100 px-2.5 py-1.5 dark:bg-gray-800"
              >
                <Text className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
                  {animated ? '⏸ توقف انیمیشن' : '▶ پخش انیمیشن'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={NETWORK_OPTIONS}
              selectedValue={network}
              onChange={(value) => changeNetwork(value as NetworkLevel)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">هادی</Text>
            <ChoiceChips
              options={conductorOptions}
              value={conductorKey}
              onChange={(value) => setConductorKey(value)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">پایه (بتنی)</Text>
            <ChoiceChips
              options={poleOptions}
              value={poleKey}
              onChange={(value) => setPoleKey(value)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">نوع پایه</Text>
            <SegmentedControl
              options={POLE_TYPE_OPTIONS}
              selectedValue={poleType}
              onChange={(value) => setPoleType(value as PoleType)}
            />
          </View>

          <NumericField
            label="طول اسپن (m)"
            value={span}
            onChangeText={setSpan}
            placeholder="مثلاً 40"
            hint="حداکثر ۳۰۰"
          />

          <NumericField
            label="سرعت باد (m/s)"
            value={windSpeed}
            onChangeText={setWindSpeed}
            placeholder="مثلاً 25"
          />

          <NumericField
            label="دمای هوا (°C)"
            value={temperature}
            onChangeText={setTemperature}
            placeholder="مثلاً 15"
          />

          <NumericField
            label="زاویه انحراف خط (°)"
            value={lineAngle}
            onChangeText={setLineAngle}
            placeholder="مثلاً 0"
            hint="فقط برای پایه زاویه"
          />

          {result ? (
            <View className="gap-2">
              {rows.map((row) => (
                <View
                  key={row.no}
                  className="rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                      ردیف {row.no} · {row.title}
                    </Text>
                    <StatusPill
                      label={UTILIZATION_LABELS[row.level]}
                      tone={TONES[row.level]}
                    />
                  </View>

                  <Text className="mt-2 text-lg font-bold text-gray-900 dark:text-white">
                    {row.primary}
                  </Text>

                  {row.details.map((detail) => (
                    <Text
                      key={detail}
                      className="mt-1 text-right text-[11px] leading-6 text-gray-600 dark:text-gray-300"
                    >
                      {detail}
                    </Text>
                  ))}
                </View>
              ))}

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="دریافت PDF گزارش"
                disabled={printing}
                onPress={() => {
                  void handlePrint();
                }}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3.5"
                style={{ opacity: printing ? 0.6 : 1 }}
              >
                <Printer size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">
                  {printing ? 'در حال ساخت PDF…' : 'پرینت / دریافت PDF گزارش'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="خروجی اکسل (CSV) بررسی مکانیکی پایه"
                disabled={csvBusy}
                onPress={() => {
                  void handleCsv();
                }}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3.5"
                style={{ opacity: csvBusy ? 0.6 : 1 }}
              >
                <Table size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">
                  {csvBusy ? 'در حال ساخت CSV…' : 'خروجی اکسل (CSV)'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
            هادی {CONDUCTORS[conductorKey].name} · پایه {POLES[poleKey].name} (ارتفاع آزاد{' '}
            {result ? formatNumber(result.freeHeight, 1) : '—'} m). مقادیر هادی و پایه نمونه‌اند و
            باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند؛ سبز زیر ۷۰٪، نارنجی
            ۷۰ تا ۱۰۰٪ و قرمز بالای ظرفیت است. تأیید مهندس طراح لازم است.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}