import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, FileDown, Plus, Table, Trash2, Zap } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { ToolHeader } from '../../../components/ToolHeader';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { StatusPill } from '../../../components/StatusPill';
import { SummaryRow } from '../../../components/SummaryRow';
import { HeroResultCard } from '../../../components/HeroResultCard';
import { saveCalculationHistory } from '../../../services/history.service';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import {
  FEEDER_LIMITATIONS,
  FEEDER_SECTION_DEFAULTS,
  FEEDER_FORMULA_VERSION,
  analyzeFeeder,
  buildFeederCsv,
  type FeederObservationLevel,
  type FeederResult,
} from '../../../services/feeder.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';
import { getUi } from '../../../../../core/theme/gridhandUi';
import { FeederVoltageChart } from './FeederVoltageChart';

type SectionRow = {
  id: string;
  lengthKm: string;
  rOhmPerKm: string;
  xOhmPerKm: string;
};

type LoadRow = {
  id: string;
  node: number;
  pKW: string;
  qKvar: string;
};

let rowSeed = 0;
const nextId = (prefix: string) => `${prefix}-${++rowSeed}`;

const createSectionRow = (): SectionRow => ({
  id: nextId('section'),
  lengthKm: String(FEEDER_SECTION_DEFAULTS.lengthKm),
  rOhmPerKm: String(FEEDER_SECTION_DEFAULTS.rOhmPerKm),
  xOhmPerKm: String(FEEDER_SECTION_DEFAULTS.xOhmPerKm),
});

const createLoadRow = (node: number): LoadRow => ({
  id: nextId('load'),
  node,
  pKW: '100',
  qKvar: '30',
});

/** Initial illustrative feeder, exactly the reference example. */
const INITIAL_SECTIONS = [createSectionRow(), createSectionRow(), createSectionRow(), createSectionRow()];
const INITIAL_LOADS = [
  { ...createLoadRow(1), pKW: '500', qKvar: '164.34' },
  { ...createLoadRow(2), pKW: '700', qKvar: '297.96' },
  { ...createLoadRow(3), pKW: '600', qKvar: '290.59' },
  { ...createLoadRow(4), pKW: '400', qKvar: '131.47' },
];

const OBSERVATION_TONES: Record<FeederObservationLevel, 'info' | 'warn' | 'bad'> = {
  info: 'info',
  warn: 'warn',
  review: 'info',
  caution: 'bad',
};

function readField(value: string, label: string): number {
  const parsed = parseNumber(value);
  if (parsed === null) throw new Error(`${label} باید عددی معتبر باشد.`);
  return parsed;
}

export default function FeederScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const ui = getUi(isDark);

  const [sourceVoltage, setSourceVoltage] = useState('20');
  const [sectionRows, setSectionRows] = useState<SectionRow[]>(INITIAL_SECTIONS);
  const [loadRows, setLoadRows] = useState<LoadRow[]>(INITIAL_LOADS);
  const [result, setResult] = useState<FeederResult | null>(null);
  const [error, setError] = useState('');
  const { csvBusy, exportCsv } = useCsvExport(setError);

  const nodeOptions = useMemo(
    () => sectionRows.map((_, index) => ({ label: `گره ${index + 1}`, value: index + 1 })),
    [sectionRows.length]
  );

  const updateSection = (id: string, patch: Partial<SectionRow>) => {
    setSectionRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setResult(null);
  };

  const updateLoad = (id: string, patch: Partial<LoadRow>) => {
    setLoadRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setResult(null);
  };

  const addSection = () => {
    setSectionRows((rows) => [...rows, createSectionRow()]);
    setResult(null);
  };

  const removeSection = (id: string) => {
    if (sectionRows.length <= 1) return;
    const remaining = sectionRows.filter((row) => row.id !== id);
    setSectionRows(remaining);
    // A load can never point past the last node after a section is removed.
    setLoadRows((rows) => rows.map((row) => ({ ...row, node: Math.min(row.node, remaining.length) })));
    setResult(null);
  };

  const addLoad = () => {
    setLoadRows((rows) => [...rows, createLoadRow(Math.max(1, sectionRows.length))]);
    setResult(null);
  };

  const removeLoad = (id: string) => {
    setLoadRows((rows) => rows.filter((row) => row.id !== id));
    setResult(null);
  };

  const run = () => {
    try {
      const input = {
        sourceVoltageKV: readField(sourceVoltage, 'ولتاژ ابتدای فیدر'),
        sections: sectionRows.map((row, index) => ({
          lengthKm: readField(row.lengthKm, `طول قطعه ${index + 1}`),
          rOhmPerKm: readField(row.rOhmPerKm, `مقاومت قطعه ${index + 1}`),
          xOhmPerKm: readField(row.xOhmPerKm, `راکتانس قطعه ${index + 1}`),
        })),
        loads: loadRows.map((row, index) => ({
          node: row.node,
          pKW: readField(row.pKW, `توان اکتیو بار ${index + 1}`),
          qKvar: readField(row.qKvar, `توان راکتیو بار ${index + 1}`),
        })),
      };

      const computed = analyzeFeeder(input);
      setResult(computed);
      setError('');

      void saveCalculationHistory(
        'electrical.feeder-analyzer',
        input,
        {
          endVoltageKV: computed.endVoltageKV,
          endDropPercent: computed.endDropPercent,
          totalLossKW: computed.totalLossKW,
          converged: computed.converged,
        },
        { formulaVersion: FEEDER_FORMULA_VERSION }
      ).catch(() => {});
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : 'محاسبه فیدر ناموفق بود.');
    }
  };

  const exportPdf = async () => {
    if (!result) return;

    try {
      await printToolReport({
        title: 'تحلیل فیدر توزیع',
        subtitle: `${formatNumber(result.sourceVoltageKV, 2)} kV · ${formatNumber(result.totalLengthKm, 2)} km · ${result.sectionResults.length} قطعه · ${loadRows.length} بار`,
        sections: [
          {
            title: 'جمع‌بندی فیدر',
            rows: [
              { label: 'توان اکتیو کل', value: `${formatNumber(result.totalPKW, 2)} kW` },
              { label: 'توان راکتیو کل', value: `${formatNumber(result.totalQKvar, 2)} kvar` },
              { label: 'ولتاژ انتهای فیدر', value: `${formatNumber(result.endVoltageKV, 4)} kV` },
              {
                label: 'افت ولتاژ انتهای فیدر',
                value: `${formatNumber(result.endDropPercent, 3)} %`,
                status: result.endDropPercent > 5 ? 'warn' : 'ok',
              },
              { label: 'تلفات اهمی خطوط', value: `${formatNumber(result.totalLossKW, 3)} kW` },
              {
                label: 'وضعیت همگرایی',
                value: result.converged ? `همگرا در ${result.iterations} تکرار` : 'به حد تکرار رسید؛ نیازمند بررسی',
                status: result.converged ? 'ok' : 'warn',
              },
            ],
          },
          {
            title: 'قطعات خط',
            rows: result.sectionResults.map((section) => ({
              label: `قطعه ${section.section} (${formatNumber(section.fromKm, 2)}–${formatNumber(section.toKm, 2)} km)`,
              value: `${formatNumber(section.currentA, 2)} A · افت ${formatNumber(section.voltageDropPercentFromSource, 3)}٪ · تلفات ${formatNumber(section.copperLossKW, 3)} kW`,
            })),
          },
        ],
        notes: result.observations.map((observation) => `${observation.title}: ${observation.text}`),
      });
    } catch (caught) {
      Alert.alert(
        'خطا در ساخت گزارش',
        caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.'
      );
    }
  };

  const handleCsv = () => {
    if (!result) return;

    setError('');
    void exportCsv('feeder-analysis', (stamp) =>
      buildFeederCsv(result, { title: 'گزارش تحلیل فیدر توزیع', generatedAt: stamp })
    );
  };

  const minVoltage = result ? Math.min(...result.voltagePoints.map((point) => point.voltageKV)) : 0;
  const maxVoltage = result ? Math.max(...result.voltagePoints.map((point) => point.voltageKV)) : 0;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title="تحلیل فیدر" onBack={() => router.back()} />

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-4 pb-32" keyboardShouldPersistTaps="handled">
          <View className="rounded-2xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950">
            <Text className="text-right text-sm leading-6 text-blue-800 dark:text-blue-200">
              مدل مقدماتی پخش بار فیدر شعاعی سه‌فاز متعادل با مسیر اصلی واحد: جریان هر قطعه، پروفیل ولتاژ،
              تلفات اهمی و برداشت‌های مهندسی. نتایج جایگزین پخش بار معتبر نیست.
            </Text>
          </View>

          <NumericField
            label="ولتاژ ابتدای فیدر (kV)"
            value={sourceVoltage}
            onChangeText={(value) => {
              setSourceVoltage(value);
              setResult(null);
            }}
            placeholder="20"
          />

          <View className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-extrabold text-black dark:text-white">قطعات خط</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="افزودن قطعه خط"
                onPress={addSection}
                className="flex-row items-center gap-1 rounded-xl bg-gray-100 px-3 py-2 dark:bg-gray-800"
              >
                <Plus size={14} color={ui.blue} />
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">افزودن قطعه</Text>
              </TouchableOpacity>
            </View>
            <Text className="text-right text-sm text-black dark:text-white">
              R و X بر حسب Ω/km در هر فاز و طول بر حسب km است. قطعه ۱ به ابتدای فیدر وصل است.
            </Text>

            {sectionRows.map((row, index) => (
              <View
                key={row.id}
                className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">قطعه {index + 1}</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`حذف قطعه ${index + 1}`}
                    disabled={sectionRows.length <= 1}
                    onPress={() => removeSection(row.id)}
                    className="h-8 w-8 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800"
                    style={{ opacity: sectionRows.length <= 1 ? 0.4 : 1 }}
                  >
                    <Trash2 size={14} color={isDark ? '#F87171' : '#DC2626'} />
                  </TouchableOpacity>
                </View>

                <NumericField
                  label="طول (km)"
                  value={row.lengthKm}
                  onChangeText={(value) => updateSection(row.id, { lengthKm: value })}
                  placeholder="1.5"
                />
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField
                      label="R (Ω/km)"
                      value={row.rOhmPerKm}
                      onChangeText={(value) => updateSection(row.id, { rOhmPerKm: value })}
                      placeholder="0.32"
                    />
                  </View>
                  <View className="flex-1">
                    <NumericField
                      label="X (Ω/km)"
                      value={row.xOhmPerKm}
                      onChangeText={(value) => updateSection(row.id, { xOhmPerKm: value })}
                      placeholder="0.35"
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>

          <View className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-extrabold text-black dark:text-white">بارهای متصل</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="افزودن بار"
                onPress={addLoad}
                className="flex-row items-center gap-1 rounded-xl bg-gray-100 px-3 py-2 dark:bg-gray-800"
              >
                <Plus size={14} color={ui.blue} />
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">افزودن بار</Text>
              </TouchableOpacity>
            </View>
            <Text className="text-right text-sm text-black dark:text-white">
              گره ۱ انتهای قطعه اول است. P بر حسب kW و Q بر حسب kvar؛ Q خازنی را منفی وارد کنید.
            </Text>

            {loadRows.length === 0 ? (
              <Text className="rounded-xl bg-white p-3 text-right text-sm text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                باری ثبت نشده است؛ فیدر بدون بار تحلیل می‌شود.
              </Text>
            ) : null}

            {loadRows.map((row, index) => (
              <View
                key={row.id}
                className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">بار {index + 1}</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`حذف بار ${index + 1}`}
                    onPress={() => removeLoad(row.id)}
                    className="h-8 w-8 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800"
                  >
                    <Trash2 size={14} color={isDark ? '#F87171' : '#DC2626'} />
                  </TouchableOpacity>
                </View>

                <Text className="text-sm font-bold text-gray-700 dark:text-gray-300">گره اتصال</Text>
                <ChoiceChips
                  dense
                  options={nodeOptions}
                  value={row.node}
                  onChange={(value) => updateLoad(row.id, { node: value })}
                />

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField
                      label="P (kW)"
                      value={row.pKW}
                      onChangeText={(value) => updateLoad(row.id, { pKW: value })}
                      placeholder="500"
                    />
                  </View>
                  <View className="flex-1">
                    <NumericField
                      label="Q (kvar)"
                      value={row.qKvar}
                      onChangeText={(value) => updateLoad(row.id, { qKvar: value })}
                      placeholder="164"
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="تحلیل فیدر"
            onPress={run}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3.5"
          >
            <Zap size={18} color="#FFFFFF" />
            <Text className="text-lg font-bold text-white">تحلیل فیدر</Text>
          </TouchableOpacity>

          {!!error ? (
            <Text className="text-right text-sm leading-6 text-red-600 dark:text-red-400">{error}</Text>
          ) : null}

          {result ? (
            <View className="gap-3">
              <HeroResultCard
                label="افت ولتاژ انتهای فیدر"
                value={formatNumber(result.endDropPercent, 3)}
                unit="%"
                tone={result.endDropPercent > 5 ? 'blue' : 'green'}
                subvalues={[
                  { label: 'ولتاژ انتهای فیدر', value: `${formatNumber(result.endVoltageKV, 4)} kV` },
                  { label: 'تلفات اهمی خطوط', value: `${formatNumber(result.totalLossKW, 3)} kW` },
                ]}
                note={result.converged ? `همگرا در ${result.iterations} تکرار` : 'بدون همگرایی'}
              />

              <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
                <Text className="mb-1 text-right text-base font-extrabold text-black dark:text-white">جزئیات محاسبه</Text>
                <SummaryRow label="توان اکتیو کل" value={`${formatNumber(result.totalPKW, 2)} kW`} />
                <SummaryRow label="توان راکتیو کل" value={`${formatNumber(result.totalQKvar, 2)} kvar`} />
                <SummaryRow label="ولتاژ انتهای فیدر" value={`${formatNumber(result.endVoltageKV, 4)} kV`} />
                <SummaryRow label="افت ولتاژ انتها" value={`${formatNumber(result.endDropPercent, 3)} %`} />
                <SummaryRow label="تلفات اهمی خطوط" value={`${formatNumber(result.totalLossKW, 3)} kW`} />
                <SummaryRow label="طول کل مسیر" value={`${formatNumber(result.totalLengthKm, 2)} km`} />

                <View className="mt-2 flex-row flex-wrap gap-2">
                  <StatusPill
                    tone={result.endDropPercent > 5 ? 'warn' : 'good'}
                    label={result.endDropPercent > 5 ? 'افت ولتاژ بالای ۵٪' : 'افت ولتاژ زیر ۵٪'}
                  />
                  <StatusPill
                    tone={result.converged ? 'good' : 'bad'}
                    label={result.converged ? `همگرا (${result.iterations} تکرار)` : 'بدون همگرایی'}
                  />
                </View>
              </View>

              <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <Text className="text-right text-base font-extrabold text-black dark:text-white">پروفیل ولتاژ</Text>
                <FeederVoltageChart
                  points={result.voltagePoints}
                  min={minVoltage}
                  max={maxVoltage}
                  color={ui.blue}
                  labelColor={ui.muted}
                  gridColor={ui.border}
                />
                <Text className="text-right text-sm text-black dark:text-white">
                  محور افقی فاصله از ابتدای فیدر (km) و محور عمودی ولتاژ (kV) است.
                </Text>
              </View>

              <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <Text className="text-right text-base font-extrabold text-black dark:text-white">جدول قطعات</Text>
                {result.sectionResults.map((section) => (
                  <View
                    key={section.section}
                    className="gap-1 rounded-xl bg-gray-50 p-2.5 dark:bg-gray-950"
                  >
                    <Text className="text-right text-sm font-bold text-gray-800 dark:text-gray-100">
                      قطعه {section.section} · {formatNumber(section.fromKm, 2)}–{formatNumber(section.toKm, 2)} km
                    </Text>
                    <SummaryRow
                      label="جریان / توان پشت قطعه"
                      value={`${formatNumber(section.currentA, 2)} A / ${formatNumber(section.downstreamPKW, 1)} kW`}
                    />
                    <SummaryRow
                      label="ولتاژ ابتدا / انتها"
                      value={`${formatNumber(section.sendingVoltageKV, 3)} / ${formatNumber(section.receivingVoltageKV, 3)} kV`}
                    />
                    <SummaryRow
                      label="افت تا این گره / تلفات"
                      value={`${formatNumber(section.voltageDropPercentFromSource, 3)}٪ / ${formatNumber(section.copperLossKW, 3)} kW`}
                    />
                  </View>
                ))}
              </View>

              <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <Text className="text-right text-base font-extrabold text-black dark:text-white">برداشت مهندسی مقدماتی</Text>
                {result.observations.map((observation) => (
                  <View key={observation.title} className="gap-1">
                    <View className="flex-row items-center justify-between">
                      <Text className="flex-1 text-right text-sm font-bold text-gray-800 dark:text-gray-100">
                        {observation.title}
                      </Text>
                      <StatusPill
                        tone={OBSERVATION_TONES[observation.level]}
                        label={
                          observation.level === 'warn'
                            ? 'هشدار'
                            : observation.level === 'caution'
                              ? 'احتیاط'
                              : observation.level === 'review'
                                ? 'بررسی'
                                : 'اطلاع'
                        }
                      />
                    </View>
                    <Text className="text-right text-sm leading-6 text-black dark:text-white">
                      {observation.text}
                    </Text>
                  </View>
                ))}
              </View>

              <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">محدودیت‌های مدل</Text>
                {FEEDER_LIMITATIONS.map((item) => (
                  <Text key={item} className="text-right text-sm leading-6 text-black dark:text-white">
                    · {item}
                  </Text>
                ))}
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="دریافت گزارش PDF"
                onPress={() => {
                  void exportPdf();
                }}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5"
              >
                <FileDown size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">پرینت / دریافت PDF گزارش</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="خروجی اکسل (CSV) تحلیل فیدر"
                disabled={csvBusy}
                onPress={handleCsv}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3.5"
                style={{ opacity: csvBusy ? 0.6 : 1 }}
              >
                <Table size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">خروجی اکسل (CSV)</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
