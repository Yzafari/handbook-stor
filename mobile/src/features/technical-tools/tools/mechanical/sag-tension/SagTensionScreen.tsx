import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Printer, Table } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { SummaryRow } from '../../../components/SummaryRow';
import { StaticTableViewer } from '../../../components/StaticTableViewer';
import { ToolHeader } from '../../../components/ToolHeader';
import { ConductorPicker } from '../../../components/ConductorPicker';
import { HeroResultCard } from '../../../components/HeroResultCard';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import { getConductor } from '../../../services/conductorCatalog';
import { POLE_LIST, getPole } from '../../../services/poleCatalog';
import {
  UTILIZATION_LABELS,
  classifyUtilization,
} from '../../../services/pole-mechanical.service';
import {
  CHECK_STATUS_LABELS,
  DEFAULT_EDS_PERCENT,
  SAG_TENSION_NOTES,
  buildSagTensionCsv,
  calculateSagTension,
  type GuyType,
  type PoleCheckResult,
  type SagPoleInput,
  type SagTensionResult,
  type SupportType,
} from '../../../services/sag-tension.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';

const SUPPORT_OPTIONS: { label: string; value: SupportType }[] = [
  { label: 'عبوری', value: 'susp' },
  { label: 'زاویه‌دار', value: 'angle' },
  { label: 'انتهایی / دِداند', value: 'dead' },
];

const GUY_OPTIONS: { label: string; value: GuyType }[] = [
  { label: 'بدون مهار', value: 'none' },
  { label: 'با گای و مهار', value: 'guy' },
  { label: 'دابل‌پل', value: 'double' },
  { label: 'اسپیندل', value: 'spindle' },
];

type PoleFormState = {
  enabled: boolean;
  poleId: string;
  supportType: SupportType;
  lineAngle: string;
  guyType: GuyType;
  effectiveHeight: string;
  attachHeight: string;
  allowableMoment: string;
  topDia: string;
  bottomDia: string;
  weight: string;
};

const DEFAULT_POLE_FORM: PoleFormState = {
  enabled: false,
  poleId: 'concrete_9_400',
  supportType: 'susp',
  lineAngle: '30',
  guyType: 'none',
  effectiveHeight: '',
  attachHeight: '',
  allowableMoment: '',
  topDia: '',
  bottomDia: '',
  weight: '',
};

function optionalNumber(text: string): number | undefined {
  const value = parseNumber(text);
  return value !== null ? value : undefined;
}

function toPoleInput(form: PoleFormState): SagPoleInput | undefined {
  if (!form.enabled) return undefined;
  return {
    poleId: form.poleId,
    supportType: form.supportType,
    lineAngleDeg: form.supportType === 'angle' ? (parseNumber(form.lineAngle) ?? 0) : 0,
    guyType: form.guyType,
    attachmentHeightM: optionalNumber(form.attachHeight),
    effectiveHeightM: optionalNumber(form.effectiveHeight),
    allowableMomentDaNm: optionalNumber(form.allowableMoment),
    topDiameterMm: optionalNumber(form.topDia),
    bottomDiameterMm: optionalNumber(form.bottomDia),
    weightDaN: optionalNumber(form.weight),
  };
}

const POLE_OPTIONS = [
  ...POLE_LIST.map((item) => ({ label: item.nameFa, value: item.id })),
  { label: 'ورود دستی پایه', value: 'manual' },
];

function PoleFormCard({
  title,
  form,
  onChange,
}: {
  title: string;
  form: PoleFormState;
  onChange: (next: PoleFormState) => void;
}) {
  const selectedPole = form.poleId === 'manual' ? null : getPole(form.poleId);
  const set = <K extends keyof PoleFormState>(key: K, value: PoleFormState[K]) =>
    onChange({ ...form, [key]: value });

  return (
    <View className="gap-3 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
      <View
        className="flex-row items-center justify-between gap-2"
        style={{ flexDirection: 'row' }}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={form.enabled ? `حذف ${title}` : `افزودن ${title}`}
          onPress={() => set('enabled', !form.enabled)}
          className={
            form.enabled ? 'rounded-xl bg-red-600 px-3 py-2' : 'rounded-xl bg-blue-700 px-3 py-2'
          }
        >
          <Text className="text-sm font-extrabold text-white">
            {form.enabled ? 'حذف' : 'افزودن'}
          </Text>
        </TouchableOpacity>
        <Text className="flex-1 text-right text-base font-extrabold text-black dark:text-white">
          {title}
        </Text>
      </View>

      {form.enabled ? (
        <View className="gap-3">
          <View className="gap-2">
            <Text className="text-right text-sm font-bold text-black dark:text-white">پایه</Text>
            <ChoiceChips
              dense
              options={POLE_OPTIONS}
              value={form.poleId}
              onChange={(value) => set('poleId', String(value))}
            />
            <Text className="text-right text-xs font-semibold leading-5 text-black dark:text-white">
              {selectedPole
                ? `${selectedPole.nameFa} · ${selectedPole.categoryLabel} · ظرفیت خمشی مجاز ${formatNumber(
                    selectedPole.allowableMomentDaNm,
                    0
                  )} daN·m · ارتفاع مفید ${formatNumber(
                    selectedPole.effectiveHeightM,
                    2
                  )} m · قطر نوک/کف ${formatNumber(
                    selectedPole.topDiameterMm,
                    0
                  )}/${formatNumber(selectedPole.bottomDiameterMm, 0)} mm · ${selectedPole.note}`
                : 'برای پایه دستی، ارتفاع مفید و ظرفیت خمشی مجاز را وارد کنید.'}
            </Text>
          </View>

          <View className="gap-2">
            <Text className="text-right text-sm font-bold text-black dark:text-white">
              نوع تکیه‌گاه
            </Text>
            <ChoiceChips
              dense
              options={SUPPORT_OPTIONS}
              value={form.supportType}
              onChange={(value) => set('supportType', value as SupportType)}
            />
          </View>

          {form.supportType === 'angle' ? (
            <NumericField
              label="زاویه انحراف خط (°)"
              value={form.lineAngle}
              onChangeText={(text) => set('lineAngle', text)}
              placeholder="30"
              hint="بین ۰ و ۱۸۰ درجه"
            />
          ) : null}

          <View className="gap-2">
            <Text className="text-right text-sm font-bold text-black dark:text-white">
              وضعیت مهار
            </Text>
            <ChoiceChips
              dense
              options={GUY_OPTIONS}
              value={form.guyType}
              onChange={(value) => set('guyType', value as GuyType)}
            />
          </View>

          <NumericField
            label="ارتفاع مفید پایه (m)"
            value={form.effectiveHeight}
            onChangeText={(text) => set('effectiveHeight', text)}
            placeholder={selectedPole ? String(selectedPole.effectiveHeightM) : 'مثلاً 7.3'}
          />
          <NumericField
            label="ارتفاع نقطه اتصال کابل از زمین (m)"
            value={form.attachHeight}
            onChangeText={(text) => set('attachHeight', text)}
            placeholder={
              selectedPole
                ? String(parseNumber(form.effectiveHeight) ?? selectedPole.effectiveHeightM)
                : 'مثلاً 6.5'
            }
          />

          <NumericField
            label="ظرفیت خمشی مجاز پایه (daN·m)"
            value={form.allowableMoment}
            onChangeText={(text) => set('allowableMoment', text)}
            placeholder={selectedPole ? String(selectedPole.allowableMomentDaNm) : 'مثلاً 400'}
            hint={form.poleId === 'manual' ? 'برای پایه دستی الزامی است' : undefined}
          />
          <View className="flex-row gap-3" style={{ flexDirection: 'row' }}>
            <View className="flex-1">
              <NumericField
                label="قطر نوک (mm)"
                value={form.topDia}
                onChangeText={(text) => set('topDia', text)}
                placeholder={selectedPole ? String(selectedPole.topDiameterMm) : '160'}
              />
            </View>
            <View className="flex-1">
              <NumericField
                label="قطر کف (mm)"
                value={form.bottomDia}
                onChangeText={(text) => set('bottomDia', text)}
                placeholder={selectedPole ? String(selectedPole.bottomDiameterMm) : '280'}
              />
            </View>
          </View>
          <NumericField
            label="وزن پایه (daN)"
            value={form.weight}
            onChangeText={(text) => set('weight', text)}
            placeholder={selectedPole ? String(selectedPole.weightDaN) : '750'}
          />
        </View>
      ) : null}
    </View>
  );
}

function poleResultRows(check: PoleCheckResult, keyPrefix: string) {
  return (
    <View key={`${keyPrefix}-${check.side}`} className="gap-1">
      <Text className="mb-1 mt-2 text-right text-base font-extrabold text-black dark:text-white">
        {check.sideLabel}
      </Text>
      <SummaryRow
        label="نوع پایه و ظرفیت"
        value={`${check.pole.nameFa} · ${check.supportLabel}`}
      />
      <SummaryRow
        label="ظرفیت خمشی مجاز پایه"
        value={`${formatNumber(check.allowableMomentDaNm, 0)} daN·m`}
      />
      <SummaryRow
        label="لنگر واژگونی محاسبه‌شده"
        value={`${formatNumber(check.totalMomentDaNm, 0)} daN·m (باد هادی ${formatNumber(
          check.windMomentConductorDaNm,
          0
        )} + باد پایه ${formatNumber(check.windMomentPoleDaNm, 0)} + کشش ${formatNumber(
          check.unbalancedMomentDaNm,
          0
        )})`}
      />
      <SummaryRow
        label="درصد بهره‌برداری پایه"
        value={`${formatNumber(check.utilizationPercent, 0)}٪ · ${check.statusLabel}`}
      />
      <SummaryRow
        label="وضعیت مهار / ارتفاع اتصال کابل"
        value={`${check.guyLabel} · ${formatNumber(check.attachmentHeightM, 2)} m`}
      />
      <SummaryRow
        label="بار محوری تقریبی پایه"
        value={`${formatNumber(check.axialLoadDaN, 0)} daN`}
      />
    </View>
  );
}

export default function SagTensionScreen() {
  const router = useRouter();

  const [conductor, setConductor] = useState(() => getConductor('acsr_dog')!);
  const [span, setSpan] = useState('80');
  const [temperature, setTemperature] = useState('25');
  const [windSpeed, setWindSpeed] = useState('0');
  const [eds, setEds] = useState(String(DEFAULT_EDS_PERCENT));
  const [maxSpanOverride, setMaxSpanOverride] = useState('');
  const [minClearanceOverride, setMinClearanceOverride] = useState('');
  const [startPoleForm, setStartPoleForm] = useState(DEFAULT_POLE_FORM);
  const [endPoleForm, setEndPoleForm] = useState(DEFAULT_POLE_FORM);

  const [printing, setPrinting] = useState(false);
  const { csvBusy, exportCsv } = useCsvExport();

  const spanValue = parseNumber(span);
  const temperatureValue = parseNumber(temperature);
  const windValue = parseNumber(windSpeed);
  const edsValue = parseNumber(eds);

  const inputsValid =
    spanValue !== null &&
    spanValue > 0 &&
    temperatureValue !== null &&
    windValue !== null &&
    windValue >= 0 &&
    edsValue !== null &&
    edsValue >= 5 &&
    edsValue <= 50;

  const startPoleInput = toPoleInput(startPoleForm);
  const endPoleInput = toPoleInput(endPoleForm);

  let result: SagTensionResult | null = null;
  let error = '';

  if (inputsValid) {
    try {
      result = calculateSagTension({
        conductorKey: conductor.id,
        conductorOverride: conductor,
        spanM: spanValue,
        temperatureC: temperatureValue,
        windSpeedMs: windValue,
        edsPercent: edsValue,
        maxSpanM: optionalNumber(maxSpanOverride),
        minClearanceM: optionalNumber(minClearanceOverride),
        startPole: startPoleInput,
        endPole: endPoleInput,
      });
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'محاسبه انجام نشد.';
    }
  }

  const handleCsv = () => {
    if (!result) return;

    const current = result;
    void exportCsv('sag-tension', (stamp) =>
      buildSagTensionCsv(current, { title: 'گزارش فلش و کشش هادی', generatedAt: stamp })
    );
  };

  const handlePrint = async () => {
    if (!result) return;

    setPrinting(true);

    const current = result;
    const poleSectionRows = (check: PoleCheckResult) => [
      { label: `${check.sideLabel} — نوع پایه`, value: `${check.pole.nameFa} · ${check.supportLabel}` },
      { label: `${check.sideLabel} — ظرفیت خمشی مجاز`, value: `${formatNumber(check.allowableMomentDaNm, 0)} daN·m` },
      { label: `${check.sideLabel} — ارتفاع مفید / اتصال کابل`, value: `${formatNumber(check.effectiveHeightM, 2)} / ${formatNumber(check.attachmentHeightM, 2)} m` },
      { label: `${check.sideLabel} — وضعیت مهار`, value: check.guyLabel },
      { label: `${check.sideLabel} — لنگر باد هادی`, value: `${formatNumber(check.windMomentConductorDaNm, 0)} daN·m` },
      { label: `${check.sideLabel} — لنگر باد پایه`, value: `${formatNumber(check.windMomentPoleDaNm, 0)} daN·m` },
      { label: `${check.sideLabel} — لنگر کشش نامتعادل`, value: `${formatNumber(check.unbalancedMomentDaNm, 0)} daN·m` },
      { label: `${check.sideLabel} — لنگر کل واژگونی`, value: `${formatNumber(check.totalMomentDaNm, 0)} daN·m` },
      { label: `${check.sideLabel} — بهره‌برداری پایه`, value: `${formatNumber(check.utilizationPercent, 0)}٪ · ${check.statusLabel}` },
      { label: `${check.sideLabel} — بار محوری تقریبی`, value: `${formatNumber(check.axialLoadDaN, 0)} daN` },
    ];

    try {
      await printToolReport({
        title: 'فلش و کشش هادی',
        subtitle: `${current.conductor.name} · اسپن ${formatNumber(current.spanM, 0)} m · ${formatNumber(
          current.temperatureC,
          0
        )} °C`,
        heroResult: {
          label: 'فلش اسپن (نتیجه اصلی)',
          value: formatNumber(current.sagM, 3),
          unit: 'm',
          note: `${current.overall.label} · کشش ${formatNumber(
            current.tensionDaN,
            1
          )} daN · حداکثر فلش ${formatNumber(current.maxSagM, 3)} m${
            current.poleSelected ? '' : ' · کنترل پایه انجام نشد'
          }`,
        },
        sections: [
          {
            title: 'پارامترهای ورودی',
            rows: [
              { label: 'هادی', value: current.conductor.name },
              { label: 'مبنای بار گسیختگی', value: current.conductor.utsBasis === 'messenger' ? 'سیم نگهدارنده' : current.conductor.utsBasis === 'bundle' ? 'کل باندل' : 'هادی' },
              { label: 'منبع مشخصات', value: current.conductor.source },
              { label: 'طول اسپن', value: `${formatNumber(current.spanM, 0)} m` },
              { label: 'دمای هوا', value: `${formatNumber(current.temperatureC, 0)} °C` },
              { label: 'سرعت باد', value: `${formatNumber(current.windSpeedMs, 0)} m/s` },
              { label: 'کشش مبنا (EDS)', value: `${formatNumber(current.edsPercent, 0)}٪ بار گسیختگی در ۱۵ °C` },
              { label: 'حداکثر اسپن مجاز', value: `${formatNumber(current.maxSpanM, 0)} m` },
              { label: 'حداقل حریم از زمین', value: `${formatNumber(current.minClearanceM, 2)} m` },
            ],
          },
          {
            title: 'وضعیت کلی',
            rows: [
              {
                label: 'وضعیت کلی',
                value: current.overall.label,
                status:
                  current.overall.code === 'ok' || current.overall.code === 'conductor_ok'
                    ? 'ok'
                    : current.overall.code === 'review'
                      ? 'warn'
                      : 'bad',
              },
              ...current.overall.reasons.map((reason) => ({ label: 'دلیل', value: reason, status: 'bad' as const })),
            ],
          },
          {
            title: 'جزئیات محاسبه',
            rows: [
              { label: 'کشش هادی', value: `${formatNumber(current.tensionDaN, 1)} daN` },
              {
                label: 'تنش هادی',
                value: `${formatNumber(current.stressDaNPerMm2, 2)} daN/mm²`,
                status: current.stressStatus === 'over' ? 'bad' : current.stressStatus === 'near' ? 'warn' : 'ok',
              },
              { label: 'نسبت به بار گسیختگی', value: `${formatNumber(current.utsUsagePercent, 0)}٪` },
              { label: 'حداکثر فلش (۵۰ °C بدون باد)', value: `${formatNumber(current.maxSagM, 2)} m` },
              { label: 'فلش نسبت به اسپن', value: `${formatNumber(current.sagPercent, 2)}٪ (حد مجاز ${formatNumber(current.maxSagPercent, 0)}٪)` },
              { label: 'فلش در حالت مبنا (۱۵ °C بدون باد)', value: `${formatNumber(current.baseSagM, 2)} m` },
              { label: 'کشش در حالت مبنا', value: `${formatNumber(current.baseTensionDaN, 1)} daN` },
              { label: 'فشار باد', value: `${formatNumber(current.windSwing.pressureDaNPerM2, 1)} daN/m²` },
              { label: 'باد روی هر متر هادی', value: `${formatNumber(current.windSwing.windPerMetreDaN, 2)} daN/m` },
              { label: 'تعداد هادی بارگذار باد', value: `${formatNumber(current.windSwing.windedConductors, 0)}` },
              { label: 'وزن هادی در هر متر', value: `${formatNumber(current.weightPerMetre, 3)} daN/m` },
            ],
          },
          {
            title: 'کنترل پایه و حریم',
            note: current.poleCheck
              ? `مبنای ظرفیت پایه: ${current.poleCheck.pole.note}`
              : 'کنترل پایه، اسپن مجاز و حریم انجام نشده است.',
            rows: [
              {
                label: 'پایه بحرانی',
                value: current.criticalPole
                  ? `${current.criticalPole.label} — ${current.criticalPole.poleCheck.pole.nameFa} (بهره‌برداری ${formatNumber(current.criticalPole.poleCheck.utilizationPercent, 0)}٪)`
                  : 'انتخاب نشده',
              },
              ...(current.startPoleCheck ? poleSectionRows(current.startPoleCheck) : []),
              ...(current.endPoleCheck ? poleSectionRows(current.endPoleCheck) : []),
              {
                label: 'زاویه نوسان باد',
                value: `${formatNumber(current.windSwing.swingAngleDeg, 1)}° (حد مجاز ${formatNumber(current.windSwing.angleLimitDeg, 0)}°)`,
              },
              {
                label: 'جابه‌جایی جانبی وسط اسپن',
                value: `${formatNumber(current.windSwing.lateralSwingM, 2)} m (حد مجاز ${formatNumber(current.windSwing.displacementLimitM, 1)} m)`,
              },
              {
                label: 'اسپن واردشده / حداکثر مجاز',
                value: `${formatNumber(current.spanM, 0)} m / ${formatNumber(current.maxSpanM, 0)} m${current.poleSelected ? '' : ' (کنترل نشد)'}`,
              },
              {
                label: 'فاصله از زمین',
                value: current.clearanceCheck
                  ? `${formatNumber(current.clearanceCheck.clearanceM, 2)} m (حداقل حریم ${formatNumber(current.clearanceCheck.minClearanceM, 2)} m)`
                  : 'بدون پایه — کنترل نشد',
              },
            ],
          },
          ...(current.warnings.length > 0
            ? [
                {
                  title: 'هشدارها',
                  rows: current.warnings.map((warning) => ({ label: 'هشدار', value: warning, status: 'bad' as const })),
                },
              ]
            : []),
          {
            title: 'فلش در دماهای مختلف (بدون باد)',
            rows: current.sagTable.map((row) => ({
              label: `${formatNumber(row.temperatureC, 0)} °C`,
              value: `${formatNumber(row.sagM, 2)} m · ${formatNumber(row.tensionDaN, 0)} daN`,
            })),
          },
        ],
        notes: SAG_TENSION_NOTES,
      });
    } catch (caught) {
      Alert.alert(
        'خطا در ساخت PDF',
        caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.'
      );
    } finally {
      setPrinting(false);
    }
  };

  const statusColor =
    result?.overall.code === 'ok' || result?.overall.code === 'conductor_ok'
      ? 'text-emerald-700 dark:text-emerald-300'
      : result?.overall.code === 'review'
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-red-700 dark:text-red-300';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title="فلش و کشش هادی" onBack={() => router.back()} />

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-4 py-4 pb-32"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
            فلش و کشش یک اسپن با معادلهٔ حالت هادی، دمای هوا، سرعت باد و کشش مبنای انتخابی محاسبه
            می‌شود. با افزودن پایه ابتدا یا انتهای اسپن، کنترل اسپن مجاز، نوسان باد، فاصله از زمین
            و لنگر واژگونی هر پایه جدا انجام می‌شود و پایه بحرانی نمایش داده می‌شود.
          </Text>

          <ConductorPicker value={conductor} onChange={setConductor} />

          <NumericField
            label="طول اسپن (m)"
            value={span}
            onChangeText={setSpan}
            placeholder="مثلاً 80"
            hint={`حداکثر اسپن مجاز این هادی: ${formatNumber(conductor.maxSpanM, 0)} m`}
          />

          <View className="flex-row gap-3" style={{ flexDirection: 'row' }}>
            <View className="flex-1">
              <NumericField
                label="دمای هوا (°C)"
                value={temperature}
                onChangeText={setTemperature}
                placeholder="25"
              />
            </View>
            <View className="flex-1">
              <NumericField
                label="سرعت باد (m/s)"
                value={windSpeed}
                onChangeText={setWindSpeed}
                placeholder="0"
              />
            </View>
          </View>

          <NumericField
            label="کشش مبنا EDS (٪ بار گسیختگی)"
            value={eds}
            onChangeText={setEds}
            placeholder="20"
            hint="بین ۵ و ۵۰"
          />

          <View className="flex-row gap-3" style={{ flexDirection: 'row' }}>
            <View className="flex-1">
              <NumericField
                label="حداکثر اسپن مجاز (m) — اختیاری"
                value={maxSpanOverride}
                onChangeText={setMaxSpanOverride}
                placeholder={String(conductor.maxSpanM)}
              />
            </View>
            <View className="flex-1">
              <NumericField
                label="حداقل حریم از زمین (m) — اختیاری"
                value={minClearanceOverride}
                onChangeText={setMinClearanceOverride}
                placeholder={String(conductor.minClearanceM)}
              />
            </View>
          </View>

          <Text className="text-right text-base font-extrabold text-black dark:text-white">
            کنترل پایه (اختیاری)
          </Text>

          <PoleFormCard title="پایه ابتدای اسپن" form={startPoleForm} onChange={setStartPoleForm} />
          <PoleFormCard title="پایه انتهای اسپن" form={endPoleForm} onChange={setEndPoleForm} />

          {!startPoleInput && !endPoleInput ? (
            <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
              هیچ پایه‌ای انتخاب نشده است. محاسبه فقط تئوریک هادی انجام می‌شود و کنترل پایه، اسپن مجاز
              و حریم انجام نمی‌شود.
            </Text>
          ) : null}

          {!!error ? (
            <Text className="text-right text-sm font-bold leading-6 text-red-700 dark:text-red-300">{error}</Text>
          ) : null}

          {result ? (
            <View className="gap-3">
              <HeroResultCard
                label="فلش اسپن"
                value={formatNumber(result.sagM, 3)}
                unit="m"
                subvalues={[
                  { label: 'کشش هادی', value: `${formatNumber(result.tensionDaN, 1)} daN` },
                  { label: 'حداکثر فلش (۵۰ °C، بدون باد)', value: `${formatNumber(result.maxSagM, 3)} m` },
                  { label: 'وضعیت کلی', value: result.overall.label },
                  ...(result.criticalPole
                    ? [
                        {
                          label: 'پایه بحرانی',
                          value: `${result.criticalPole.label} (${formatNumber(
                            result.criticalPole.poleCheck.utilizationPercent,
                            0
                          )}٪)`,
                        },
                      ]
                    : []),
                ]}
                note={`وضعیت تنش: ${UTILIZATION_LABELS[classifyUtilization(result.stressDaNPerMm2 / result.allowableStressDaNPerMm2)]} · تنش مجاز (۵۰٪ گسیختگی): ${formatNumber(
                  result.allowableStressDaNPerMm2,
                  2
                )} daN/mm²${result.poleSelected ? '' : ' · کنترل پایه انجام نشد'}`}
              />

              <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <Text className={`text-right text-base font-extrabold ${statusColor}`}>
                  وضعیت کلی: {result.overall.label}
                </Text>
                {result.overall.reasons.map((reason) => (
                  <Text key={reason} className={`text-right text-sm font-semibold leading-6 ${statusColor}`}>
                    · {reason}
                  </Text>
                ))}
              </View>

              {result.warnings.length > 0 ? (
                <View className="gap-1 rounded-2xl border-2 border-amber-500 bg-amber-50 p-3 dark:border-amber-400 dark:bg-amber-950/40">
                  <Text className="text-right text-base font-extrabold text-amber-800 dark:text-amber-200">
                    هشدارها
                  </Text>
                  {result.warnings.map((warning) => (
                    <Text
                      key={warning}
                      className="text-right text-sm font-bold leading-6 text-amber-900 dark:text-amber-100"
                    >
                      · {warning}
                    </Text>
                  ))}
                </View>
              ) : null}

              <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <Text className="mb-1 text-right text-base font-extrabold text-black dark:text-white">
                  کنترل پایه و حریم
                </Text>
                {!result.poleSelected ? (
                  <Text className="mb-1 text-right text-sm font-bold leading-6 text-red-700 dark:text-red-300">
                    کنترل پایه، اسپن مجاز و حریم انجام نشده است. کنترل پایه انجام نشد.
                  </Text>
                ) : null}
                <SummaryRow
                  label="پایه بحرانی"
                  value={
                    result.criticalPole
                      ? `${result.criticalPole.label} — ${result.criticalPole.poleCheck.pole.nameFa} · بهره‌برداری ${formatNumber(
                          result.criticalPole.poleCheck.utilizationPercent,
                          0
                        )}٪ · ${result.criticalPole.poleCheck.statusLabel}`
                      : 'انتخاب نشده'
                  }
                />
                {result.startPoleCheck ? poleResultRows(result.startPoleCheck, 'start') : null}
                {result.endPoleCheck ? poleResultRows(result.endPoleCheck, 'end') : null}
                <SummaryRow
                  label="زاویه نوسان باد"
                  value={`${formatNumber(result.windSwing.swingAngleDeg, 1)}° (${CHECK_STATUS_LABELS[result.windSwing.status]} · حد مجاز ${formatNumber(
                    result.windSwing.angleLimitDeg,
                    0
                  )}°)`}
                />
                <SummaryRow
                  label="جابه‌جایی جانبی وسط اسپن"
                  value={`${formatNumber(result.windSwing.lateralSwingM, 2)} m (حد مجاز ${formatNumber(
                    result.windSwing.displacementLimitM,
                    1
                  )} m)`}
                />
                <SummaryRow
                  label="اسپن واردشده / حداکثر مجاز"
                  value={`${formatNumber(result.spanM, 0)} m / ${formatNumber(result.maxSpanM, 0)} m${
                    result.poleSelected ? '' : ' (کنترل نشد)'
                  }`}
                />
                <SummaryRow
                  label="فاصله از زمین"
                  value={
                    result.clearanceCheck
                      ? `${formatNumber(result.clearanceCheck.clearanceM, 2)} m (حداقل حریم ${formatNumber(
                          result.clearanceCheck.minClearanceM,
                          2
                        )} m)`
                      : 'بدون پایه — کنترل نشد'
                  }
                />
                <SummaryRow
                  label="فلش نسبت به اسپن"
                  value={`${formatNumber(result.sagPercent, 2)}٪ (حد مجاز ${formatNumber(result.maxSagPercent, 0)}٪)`}
                />
              </View>

              <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <Text className="mb-1 text-right text-base font-extrabold text-black dark:text-white">
                  جزئیات محاسبه
                </Text>
                <SummaryRow label="تنش هادی" value={`${formatNumber(result.stressDaNPerMm2, 2)} daN/mm²`} />
                <SummaryRow
                  label="نسبت به بار گسیختگی"
                  value={`${formatNumber(result.utsUsagePercent, 0)}٪`}
                />
                <SummaryRow
                  label="فلش در حالت مبنا (۱۵ °C، بدون باد)"
                  value={`${formatNumber(result.baseSagM, 2)} m`}
                />
                <SummaryRow
                  label="کشش در حالت مبنا"
                  value={`${formatNumber(result.baseTensionDaN, 1)} daN`}
                />
                <SummaryRow
                  label="فشار باد / بار هر متر هادی"
                  value={`${formatNumber(result.windSwing.pressureDaNPerM2, 1)} daN/m² · ${formatNumber(
                    result.windSwing.windPerMetreDaN,
                    2
                  )} daN/m · ${formatNumber(result.windSwing.windedConductors, 0)} هادی بارگذار`}
                />
                <SummaryRow
                  label="وزن هادی در هر متر"
                  value={`${formatNumber(result.weightPerMetre, 3)} daN/m`}
                />
              </View>

              <View className="gap-2 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <StaticTableViewer
                  data={{
                    title: 'فلش در دماهای مختلف (بدون باد)',
                    unit: 'm / daN',
                    columns: [
                      { key: 'temperature', label: 'دما (°C)', width: 85 },
                      { key: 'tension', label: 'کشش (daN)', width: 110 },
                      { key: 'sag', label: 'فلش (m)', width: 95 },
                    ],
                    rows: result.sagTable.map((row) => ({
                      temperature: formatNumber(row.temperatureC, 0),
                      tension: formatNumber(row.tensionDaN, 0),
                      sag: formatNumber(row.sagM, 2),
                    })),
                  }}
                />
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="دریافت PDF گزارش"
                disabled={printing}
                onPress={() => {
                  void handlePrint();
                }}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3.5"
                style={{ opacity: printing ? 0.6 : 1, flexDirection: 'row' }}
              >
                <Printer size={18} color="#FFFFFF" />
                <Text className="text-base font-extrabold text-white">
                  {printing ? 'در حال ساخت PDF…' : 'پرینت / دریافت PDF گزارش'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="خروجی اکسل (CSV) فلش و کشش هادی"
                disabled={csvBusy}
                onPress={handleCsv}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3.5"
                style={{ opacity: csvBusy ? 0.6 : 1, flexDirection: 'row' }}
              >
                <Table size={18} color="#FFFFFF" />
                <Text className="text-base font-extrabold text-white">
                  {csvBusy ? 'در حال ساخت CSV…' : 'خروجی اکسل (CSV)'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
            <Text className="text-right text-base font-extrabold text-black dark:text-white">
              محدودیت‌های محاسبه
            </Text>
            {SAG_TENSION_NOTES.map((note) => (
              <Text
                key={note}
                className="text-right text-sm font-semibold leading-6 text-black dark:text-white"
              >
                · {note}
              </Text>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
