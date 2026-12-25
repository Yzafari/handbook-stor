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
import { ArrowRight, Printer, Table } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { SummaryRow } from '../../../components/SummaryRow';
import { StaticTableViewer } from '../../../components/StaticTableViewer';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import {
  CONDUCTORS,
  CONDUCTOR_KEYS,
  UTILIZATION_LABELS,
  classifyUtilization,
} from '../../../services/pole-mechanical.service';
import {
  DEFAULT_EDS_PERCENT,
  SAG_TENSION_NOTES,
  buildSagTensionCsv,
  calculateSagTension,
  type SagTensionResult,
} from '../../../services/sag-tension.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';

export default function SagTensionScreen() {
  const router = useRouter();
  const { isDark } = useTheme();

  const [conductorKey, setConductorKey] = useState(CONDUCTOR_KEYS[2]);
  const [span, setSpan] = useState('80');
  const [temperature, setTemperature] = useState('25');
  const [windSpeed, setWindSpeed] = useState('0');
  const [eds, setEds] = useState(String(DEFAULT_EDS_PERCENT));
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

  let result: SagTensionResult | null = null;
  let error = '';

  if (inputsValid) {
    try {
      result = calculateSagTension({
        conductorKey,
        spanM: spanValue,
        temperatureC: temperatureValue,
        windSpeedMs: windValue,
        edsPercent: edsValue,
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

    try {
      await printToolReport({
        title: 'فلش و کشش هادی',
        subtitle: `${result.conductor.name} · اسپن ${formatNumber(result.spanM, 0)} m · ${formatNumber(
          result.temperatureC,
          0
        )} °C`,
        sections: [
          {
            title: 'پارامترهای ورودی',
            rows: [
              { label: 'هادی', value: result.conductor.name },
              { label: 'طول اسپن', value: `${formatNumber(result.spanM, 0)} m` },
              { label: 'دمای هوا', value: `${formatNumber(result.temperatureC, 0)} °C` },
              { label: 'سرعت باد', value: `${formatNumber(result.windSpeedMs, 0)} m/s` },
              { label: 'کشش مبنا (EDS)', value: `${formatNumber(result.edsPercent, 0)}٪ بار گسیختگی در ۱۵ °C` },
            ],
          },
          {
            title: 'نتایج محاسبه',
            rows: [
              { label: 'کشش هادی', value: `${formatNumber(result.tensionDaN, 0)} daN` },
              { label: 'فلش', value: `${formatNumber(result.sagM, 2)} m` },
              {
                label: 'تنش هادی',
                value: `${formatNumber(result.stressDaNPerMm2, 2)} daN/mm²`,
                status: result.stressDaNPerMm2 > result.allowableStressDaNPerMm2 ? 'bad' : 'ok',
              },
              { label: 'نسبت به بار گسیختگی', value: `${formatNumber(result.utsUsagePercent, 0)}٪` },
              { label: 'حداکثر فلش (۵۰ °C بدون باد)', value: `${formatNumber(result.maxSagM, 2)} m` },
              { label: 'فشار باد', value: `${formatNumber(result.windPressure, 1)} daN/m²` },
            ],
          },
          {
            title: 'فلش در دماهای مختلف (بدون باد)',
            rows: result.sagTable.map((row) => ({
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

  const conductorOptions = CONDUCTOR_KEYS.map((key) => ({
    label: CONDUCTORS[key].name,
    value: key,
  }));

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">فلش و کشش هادی</Text>

        <View className="h-10 w-10" />
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-4 py-4 pb-12"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm leading-6 text-gray-500 dark:text-gray-400">
            فلش و کشش یک اسپن با معادلهٔ حالت هادی، دمای هوا، سرعت باد و کشش مبنای انتخابی محاسبه
            می‌شود؛ همان رابطه‌ای که در «بررسی مکانیکی پایه‌ها» (ردیف ۴۶ و ۴۷) به کار رفته است.
          </Text>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">هادی</Text>
            <ChoiceChips
              options={conductorOptions}
              value={conductorKey}
              onChange={(value) => setConductorKey(value)}
            />
          </View>

          <NumericField
            label="طول اسپن (m)"
            value={span}
            onChangeText={setSpan}
            placeholder="مثلاً 80"
            hint="حداکثر ۳۰۰"
          />

          <View className="flex-row gap-3">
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

          {!!error ? (
            <Text className="text-right text-sm leading-6 text-red-600 dark:text-red-400">{error}</Text>
          ) : null}

          {result ? (
            <View className="gap-3">
              <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                <Text className="mb-1 text-right text-base font-bold text-gray-900 dark:text-white">
                  نتیجه
                </Text>
                <SummaryRow label="کشش هادی" value={`${formatNumber(result.tensionDaN, 0)} daN`} />
                <SummaryRow label="فلش" value={`${formatNumber(result.sagM, 2)} m`} />
                <SummaryRow
                  label="تنش هادی"
                  value={`${formatNumber(result.stressDaNPerMm2, 2)} daN/mm²`}
                />
                <SummaryRow
                  label="نسبت به بار گسیختگی"
                  value={`${formatNumber(result.utsUsagePercent, 0)}٪`}
                />
                <SummaryRow
                  label="حداکثر فلش (۵۰ °C، بدون باد)"
                  value={`${formatNumber(result.maxSagM, 2)} m`}
                />
                <SummaryRow
                  label="فلش در حالت مبنا (۱۵ °C، بدون باد)"
                  value={`${formatNumber(result.baseSagM, 2)} m`}
                />
                <SummaryRow
                  label="کشش در حالت مبنا"
                  value={`${formatNumber(result.baseTensionDaN, 0)} daN`}
                />
                <SummaryRow
                  label="فشار باد / بار هر متر"
                  value={`${formatNumber(result.windPressure, 1)} daN/m² · ${formatNumber(
                    result.windPerMetre,
                    2
                  )} daN/m`}
                />
                <SummaryRow
                  label="وزن هادی در هر متر"
                  value={`${formatNumber(result.weightPerMetre, 3)} daN/m`}
                />
                <Text className="mt-1 text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                  وضعیت تنش: {UTILIZATION_LABELS[classifyUtilization(result.stressDaNPerMm2 / result.allowableStressDaNPerMm2)]}
                  {' · '}
                  تنش مجاز (۵۰٪ گسیختگی): {formatNumber(result.allowableStressDaNPerMm2, 2)} daN/mm²
                </Text>
              </View>

              <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <StaticTableViewer
                  data={{
                    title: 'فلش در دماهای مختلف (بدون باد)',
                    unit: 'm / daN',
                    columns: [
                      { key: 'temperature', label: 'دما (°C)', width: 90 },
                      { key: 'tension', label: 'کشش (daN)', width: 110 },
                      { key: 'sag', label: 'فلش (m)', width: 100 },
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
                style={{ opacity: printing ? 0.6 : 1 }}
              >
                <Printer size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">
                  {printing ? 'در حال ساخت PDF…' : 'پرینت / دریافت PDF گزارش'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="خروجی اکسل (CSV) فلش و کشش هادی"
                disabled={csvBusy}
                onPress={handleCsv}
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

          <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">
              محدودیت‌های محاسبه
            </Text>
            {SAG_TENSION_NOTES.map((note) => (
              <Text
                key={note}
                className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400"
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
