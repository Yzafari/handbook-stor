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
import { Printer, Table } from 'lucide-react-native';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { NumericField } from '../../../components/NumericField';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { ToolHeader } from '../../../components/ToolHeader';
import { ConductorPicker } from '../../../components/ConductorPicker';
import { HeroResultCard } from '../../../components/HeroResultCard';
import { StatusPill, type PillTone } from '../../../components/StatusPill';
import { getConductor, type ConductorSpec } from '../../../services/conductorCatalog';
import { AnimatedDiagramFrame } from '../../../components/AnimatedDiagram';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import type { ReportStatus } from '../../../utils/reportHtml';
import {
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
  type NetworkLevel,
  type PoleKey,
  type PoleType,
  type UtilizationLevel,
} from '../../../services/pole-mechanical.service';
import { formatNumber, parseNumber, ltr } from '../../../utils/numberInput';
import { PoleSchematic } from './PoleSchematic';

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

  const [network, setNetwork] = useState<NetworkLevel>('LV');
  const [conductor, setConductor] = useState<ConductorSpec>(() => getConductor(NETWORK_DEFAULTS.LV.conductorKey)!);
  const [poleKey, setPoleKey] = useState<PoleKey>(NETWORK_DEFAULTS.LV.poleKey);
  const [poleType, setPoleType] = useState<PoleType>('susp');
  const [span, setSpan] = useState<string>(String(NETWORK_DEFAULTS.LV.span));
  const [windSpeed, setWindSpeed] = useState<string>('25');
  const [temperature, setTemperature] = useState<string>('15');
  const [lineAngle, setLineAngle] = useState<string>('0');
  const [loadFactor, setLoadFactor] = useState<string>('1.0');
  const [poleSafetyFactor, setPoleSafetyFactor] = useState<string>('1.0');
  const [maxTemp, setMaxTemp] = useState<string>('50');
  const [animated, setAnimated] = useState(true);
  const [printing, setPrinting] = useState(false);
  const { csvBusy, exportCsv } = useCsvExport();

  const changeNetwork = (value: NetworkLevel) => {
    const defaults = NETWORK_DEFAULTS[value];
    setNetwork(value);
    setConductor(getConductor(defaults.conductorKey)!);
    setPoleKey(defaults.poleKey);
    setSpan(String(defaults.span));
  };

  const spanValue = parseNumber(span);
  const windValue = parseNumber(windSpeed);
  const temperatureValue = parseNumber(temperature);
  const angleValue = parseNumber(lineAngle);
  const loadFactorValue = parseNumber(loadFactor) ?? 1.0;
  const poleSafetyFactorValue = parseNumber(poleSafetyFactor) ?? 1.0;
  const maxTempValue = parseNumber(maxTemp) ?? 50;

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
        conductorKey: conductor.id,
        conductorOverride: conductor,
        poleKey,
        poleType,
        span: spanValue,
        windSpeed: windValue,
        temperature: temperatureValue,
        lineAngle: angleValue,
        loadFactor: loadFactorValue,
        poleSafetyFactor: poleSafetyFactorValue,
        maxConductorTemp: maxTempValue,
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
          primary: ltr(`${formatNumber(result.tension, 0)} daN`),
          details: [
            `${formatNumber((result.tension / result.conductor.uts) * 100, 0)}٪ بار گسیختگی (${result.conductor.uts} daN)`,
            `کشش مبنا (EDS، ۲۰٪ در ۱۵°C): ${formatNumber(result.baseTension, 0)} daN`,
          ],
          level: classifyUtilization(result.stressRatio),
        },
        {
          no: '۴۷',
          title: 'فلش (Sag)',
          primary: ltr(`${formatNumber(result.sag, 2)} m`),
          details: [
            `فلش قائم (حداکثر دما ${result.maxTemp}°C): ${formatNumber(result.maxSag, 2)} m`,
            `فلش حاصل‌ضرب (باد): ${formatNumber(result.sagResultant, 2)} m · جابه‌جایی جانبی: ${formatNumber(result.lateralDisplacement, 2)} m`,
            `زاویه نوسان: ${formatNumber(result.swingAngle, 1)}°`,
            `ارتفاع هادی از زمین: ${formatNumber(result.clearance, 2)} m (حداقل ${result.minClearance} m)`,
          ],
          level: classifyClearance(result.clearance, result.minClearance),
        },
        {
          no: '۴۸',
          title: 'فاصله پایه‌ها',
          primary: ltr(`حداکثر ${maxSpan >= 300 ? 'بیش از ۳۰۰' : formatNumber(maxSpan, 0)} m`),
          details: [`اسپن فعلی: ${formatNumber(spanValue ?? 0, 0)} m`],
          level: classifySpan(spanValue ?? 0, maxSpan),
        },
        {
          no: '۴۹',
          title: 'بار وارد بر پایه',
          primary: ltr(`${formatNumber(result.equivalentTipLoad, 0)} از ${result.pole.strength} daN (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`),
          details: [
            `بار قائم هادی‌ها: ${formatNumber(result.verticalLoad, 0)} daN`,
            `بار عرضی ${formatNumber(result.transverseLoad, 0)} — طولی ${formatNumber(result.longitudinalLoad, 0)} daN`,
            `گشتاور پایه: ${formatNumber(result.moment, 0)} daN·m (${formatNumber(result.utilization * 100, 0)}٪ ظرفیت)`,
          ],
          level: classifyUtilization(result.utilization),
        },
        {
          no: '۵۰',
          title: 'نیروی باد',
          primary: ltr(`${formatNumber(result.windPressure, 1)} daN/m²`),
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
          primary: ltr(`${formatNumber(result.moment, 0)} daN·m`),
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
          primary: ltr(`${formatNumber(result.stress, 2)} daN/mm²`),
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
        heroResult: {
          label: 'بار معادل نوک پایه (نتیجه اصلی)',
          value: formatNumber(result.equivalentTipLoad, 0),
          unit: 'daN',
          note: `ظرفیت پایه ${formatNumber(result.pole.strength, 0)} daN · ${formatNumber(result.utilization * 100, 0)}٪ استفاده · کشش هادی ${formatNumber(result.tension, 0)} daN · فلش ${formatNumber(result.sag, 2)} m`,
        },
        sections: [
          {
            title: 'پارامترهای ورودی',
            rows: [
              { label: 'نوع شبکه', value: network === 'LV' ? 'فشار ضعیف (۰٫۴ kV)' : 'فشار متوسط (۲۰ kV)' },
              { label: 'هادی', value: result.conductor.name },
              { label: 'پایه', value: result.pole.name },
              { label: 'نوع پایه', value: POLE_TYPE_LABELS[poleType] },
              { label: 'طول اسپن', value: ltr(`${formatNumber(spanValue ?? 0, 0)} m`) },
              { label: 'سرعت باد', value: ltr(`${formatNumber(windValue ?? 0, 0)} m/s`) },
              { label: 'دمای هوا', value: ltr(`${formatNumber(temperatureValue ?? 0, 0)} °C`) },
              { label: 'زاویه انحراف خط', value: ltr(`${formatNumber(angleValue ?? 0, 0)}°`) },
              { label: 'ضریب بار طراحی', value: ltr(`${formatNumber(loadFactorValue, 2)}`) },
              { label: 'ضریب اطمینان ظرفیت پایه', value: ltr(`${formatNumber(poleSafetyFactorValue, 2)}`) },
              { label: 'دمای بیشینه هادی', value: ltr(`${formatNumber(maxTempValue, 0)} °C`) },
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
          'کشش مبنا در ۲۰٪ بار گسیختگی و دمای ۱۵ درجه، معادله حالت هادی و ضریب پسا ۱.۰ برای هادی و ۰.۸ برای پایه به کار رفته است.',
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

  const poleOptions = POLE_KEYS.map((key) => ({ label: POLES[key].name, value: key }));

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title="بررسی مکانیکی پایه‌ها" onBack={() => router.back()} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-5 pb-32"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm leading-6 text-black dark:text-white">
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
                    : 'text-base text-black dark:text-white'
                }
              >
                {inputError || 'برای مشاهده شماتیک، اسپن، باد و دما را عددی وارد کنید.'}
              </Text>
            </View>
          )}

          {result ? (
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="text-sm text-black dark:text-white">وضعیت:</Text>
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
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-300">
                  {animated ? '⏸ توقف انیمیشن' : '▶ پخش انیمیشن'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={NETWORK_OPTIONS}
              selectedValue={network}
              onChange={(value) => changeNetwork(value as NetworkLevel)}
            />
          </View>

          <ConductorPicker value={conductor} onChange={setConductor} network={network} />

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">پایه (بتنی)</Text>
            <ChoiceChips
              options={poleOptions}
              value={poleKey}
              onChange={(value) => setPoleKey(value)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">نوع پایه</Text>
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

          <NumericField
            label="ضریب بار طراحی (Load Factor)"
            value={loadFactor}
            onChangeText={setLoadFactor}
            placeholder="مثلاً 1.0"
            hint="پیش‌فرض ۱٫۰"
          />

          <NumericField
            label="ضریب اطمینان ظرفیت پایه"
            value={poleSafetyFactor}
            onChangeText={setPoleSafetyFactor}
            placeholder="مثلاً 1.0"
            hint="پیش‌فرض ۱٫۰"
          />

          <NumericField
            label="دمای بیشینه هادی (°C)"
            value={maxTemp}
            onChangeText={setMaxTemp}
            placeholder="مثلاً 50"
            hint="برای حداکثر فلش"
          />

          {result ? (
            <View
              className={`rounded-2xl border p-3 ${
                result.overallStatus === 'bad'
                  ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950'
                  : result.overallStatus === 'warn'
                    ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950'
                    : 'border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950'
              }`}
            >
              <Text
                className={`text-right text-base font-extrabold ${
                  result.overallStatus === 'bad'
                    ? 'text-red-700 dark:text-red-300'
                    : result.overallStatus === 'warn'
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-green-700 dark:text-green-300'
                }`}
              >
                وضعیت کلی:{' '}
                {result.overallStatus === 'bad'
                  ? 'خارج از حد'
                  : result.overallStatus === 'warn'
                    ? 'نیاز به بازنگری'
                    : 'مطابق ضوابط'}
              </Text>
              {result.overallReasons.length > 0 ? (
                <View className="mt-1 gap-1">
                  {result.overallReasons.map((reason, index) => (
                    <Text
                      key={`${reason}-${index}`}
                      className="text-right text-sm font-semibold text-red-700 dark:text-red-300"
                    >
                      • {reason}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {result ? (
            <View className="gap-2">
              <HeroResultCard
                label="بار معادل نوک پایه"
                value={ltr(formatNumber(result.equivalentTipLoad, 0))}
                unit={`از ${formatNumber(result.pole.strength, 0)} daN`}
                tone="blue"
                subvalues={[
                  { label: 'کشش هادی', value: ltr(`${formatNumber(result.tension, 0)} daN`) },
                  { label: 'فلش (Sag)', value: ltr(`${formatNumber(result.sag, 2)} m`) },
                  { label: 'درصد استفاده از ظرفیت پایه', value: ltr(`${formatNumber(result.utilization * 100, 0)}٪`) },
                ]}
              />

              <Text className="mt-1 text-right text-base font-extrabold text-black dark:text-white">
                جزئیات محاسبه (ردیف‌های ۴۶ تا ۵۲)
              </Text>

              {rows.map((row) => (
                <View
                  key={row.no}
                  className="rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900"
                >
                  <View className="flex-row items-center justify-between" style={{ flexDirection: 'row' }}>
                    <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white">
                      ردیف {row.no} · {row.title}
                    </Text>
                    <StatusPill
                      label={UTILIZATION_LABELS[row.level]}
                      tone={TONES[row.level]}
                    />
                  </View>

                  <Text className="mt-2 text-right text-2xl font-black text-black dark:text-white">
                    {row.primary}
                  </Text>

                  {row.details.map((detail) => (
                    <Text
                      key={detail}
                      className="mt-1 text-right text-sm font-semibold leading-6 text-black dark:text-white"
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

          <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
            هادی {conductor.name} · پایه {POLES[poleKey].name} (ارتفاع آزاد{' '}
            {result ? formatNumber(result.freeHeight, 1) : '—'} m). مقادیر هادی و پایه نمونه‌اند و
            باید با کاتالوگ سازنده و استاندارد شرکت توزیع تطبیق داده شوند؛ سبز زیر ۷۰٪، نارنجی
            ۷۰ تا ۱۰۰٪ و قرمز بالای ظرفیت است. تأیید مهندس طراح لازم است.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}