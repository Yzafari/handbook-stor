import React, { useEffect, useState } from 'react';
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
import { ArrowRight, Plus, Trash2, Zap } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { HeroResultCard } from '../../../components/HeroResultCard';
import { useToolPdf } from '../../../hooks/useToolPdf';
import { saveCalculationHistory } from '../../../services/history.service';
import {
  HARMONICS_FORMULA_VERSION,
  calculateHarmonics,
  type HarmonicEntry,
  type HarmonicsResult,
} from '../../../services/harmonics.service';
import { formatNumber, parseNumber, readOptionalNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';

import { ToolHeader } from '../../../components/ToolHeader';
type HarmonicRow = {
  order: string;
  current: string;
};

const INITIAL_ROWS: HarmonicRow[] = [
  { order: '3', current: '' },
  { order: '5', current: '' },
  { order: '7', current: '' },
];

export default function HarmonicsScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.harmonics');

  const [fundamental, setFundamental] = useState<string>('');
  const [rows, setRows] = useState<HarmonicRow[]>(INITIAL_ROWS);
  const [result, setResult] = useState<HarmonicsResult | null>(null);

  useEffect(() => {
    setResult(null);
  }, [fundamental, rows]);

  const updateRow = (index: number, key: keyof HarmonicRow, value: string) => {
    setRows((previous) =>
      previous.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
    );
  };

  const addRow = () => {
    setRows((previous) => [...previous, { order: '', current: '' }]);
  };

  const removeRow = (index: number) => {
    setRows((previous) => previous.filter((_, rowIndex) => rowIndex !== index));
  };

  const handleCalculate = async () => {
    const fundamentalValue = parseNumber(fundamental);

    if (fundamentalValue === null) {
      Alert.alert('ورودی نامعتبر', 'جریان اصلی (هارمونیک اول) را به صورت عددی وارد کنید.');
      return;
    }

    const entries: HarmonicEntry[] = [];

    for (const row of rows) {
      const currentField = readOptionalNumber(row.current);

      if (!currentField.ok) {
        Alert.alert('ورودی نامعتبر', 'جریان هارمونیک‌ها باید عددی باشند یا خالی بمانند.');
        return;
      }

      // A blank current means "this harmonic is not present".
      if (currentField.value === null) continue;

      const orderValue = parseNumber(row.order);

      if (orderValue === null) {
        Alert.alert('ورودی نامعتبر', 'مرتبه هر هارمونیک را به صورت عددی وارد کنید.');
        return;
      }

      entries.push({ order: orderValue, current: currentField.value });
    }

    let calculated: HarmonicsResult;

    try {
      calculated = calculateHarmonics(fundamentalValue, entries);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در محاسبه', message);
      return;
    }

    setResult(calculated);

    try {
      await saveCalculationHistory(
        'electrical.harmonics',
        { fundamental: fundamentalValue, harmonics: entries },
        calculated,
        { formulaVersion: HARMONICS_FORMULA_VERSION }
      );
    } catch {
      // A history persistence failure must not hide a valid calculation result.
    }
  };

  const resultRows = result
    ? [
        {
          label: 'مجموع هارمونیک‌ها √(Σ I_h²)',
          value: `${formatNumber(result.harmonicsRms, 2)} A`,
        },
        {
          label: 'ضریب اعوجاج THD_I',
          value: `${formatNumber(result.thdPercent, 2)} %`,
        },
        {
          label: 'جریان مؤثر کل I_RMS',
          value: `${formatNumber(result.rmsCurrent, 2)} A`,
        },
        {
          label: 'هارمونیک غالب',
          value:
            result.dominantOrder === null
              ? '—'
              : `مرتبه ${result.dominantOrder} با ${formatNumber(result.dominantCurrent, 2)} A`,
        },
      ]
    : [];

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title={"بررسی هارمونیک‌ها"} onBack={() => router.back()} right={<ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf(
              result
                ? {
                    title: 'بررسی هارمونیک‌ها',
                    sections: [
                      {
                        title: 'پارامترهای ورودی',
                        rows: [
                          { label: 'جریان اصلی I₁', value: `${fundamental} A` },
                          ...rows
                            .filter((row) => row.current.trim() !== '')
                            .map((row) => ({
                              label: `هارمونیک مرتبه ${row.order}`,
                              value: `${row.current} A`,
                            })),
                        ],
                      },
                      { title: 'نتایج محاسبه', rows: resultRows },
                    ],
                  }
                : null
            )
          }
        />} />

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
            جریان اصلی و دامنه هر هارمونیک را وارد کنید تا THD جریان و جریان مؤثر کل محاسبه شود.
            ردیف‌هایی که جریانشان خالی بماند نادیده گرفته می‌شوند.
          </Text>

          <NumericField
            label="جریان اصلی I₁ (A)"
            value={fundamental}
            onChangeText={setFundamental}
            placeholder="مثلاً 100"
          />

          <View className="gap-3">
            <Text className="text-base font-extrabold text-black dark:text-white">هارمونیک‌ها</Text>

            {rows.map((row, index) => (
              <View key={index} className="flex-row items-end gap-2">
                <View className="w-24 gap-2">
                  <Text className="text-sm font-semibold text-black dark:text-white">
                    مرتبه
                  </Text>
                  <TextInput
                    value={row.order}
                    onChangeText={(value) => updateRow(index, 'order', value)}
                    keyboardType="numeric"
                    placeholder="3"
                    placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    className="rounded-xl border border-gray-200 bg-white px-3 py-3 text-center text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                  />
                </View>

                <View className="flex-1 gap-2">
                  <Text className="text-sm font-semibold text-black dark:text-white">
                    جریان هارمونیک (A)
                  </Text>
                  <TextInput
                    value={row.current}
                    onChangeText={(value) => updateRow(index, 'current', value)}
                    keyboardType="numeric"
                    placeholder="مثلاً 8"
                    placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="حذف هارمونیک"
                  onPress={() => removeRow(index)}
                  className="h-12 w-12 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950"
                >
                  <Trash2 size={18} color={isDark ? '#F87171' : '#DC2626'} />
                </TouchableOpacity>
              </View>
            ))}

            <TouchableOpacity
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="افزودن هارمونیک"
              onPress={addRow}
              className="flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900"
            >
              <Plus size={16} color={isDark ? '#93C5FD' : '#1D4ED8'} />
              <Text className="text-sm font-bold text-blue-700 dark:text-blue-300">
                افزودن هارمونیک
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="محاسبه"
            onPress={() => {
              void handleCalculate();
            }}
            className="mt-2 flex-row items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3.5"
          >
            <Zap size={18} color="#FFFFFF" />
            <Text className="text-lg font-bold text-white">محاسبه</Text>
          </TouchableOpacity>

          {result ? (
            <View className="gap-3">
              <HeroResultCard
                label="ضریب اعوجاج جریان THD_I"
                value={formatNumber(result.thdPercent, 2)}
                unit="%"
                subvalues={[
                  { label: 'جریان مؤثر کل I_RMS', value: `${formatNumber(result.rmsCurrent, 2)} A` },
                  { label: 'مجموع هارمونیک‌ها', value: `${formatNumber(result.harmonicsRms, 2)} A` },
                ]}
              />

              <View className="rounded-2xl border border-gray-300 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
                <Text className="text-base font-extrabold text-black dark:text-white">
                  جزئیات محاسبه
                </Text>

                <View className="mt-3 gap-2">
                  {resultRows.map((row) => (
                    <View
                      key={row.label}
                      className="flex-row items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-950"
                      style={{ flexDirection: 'row' }}
                    >
                      <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white">
                        {row.label}
                      </Text>
                      <Text className="text-base font-extrabold text-black dark:text-white">
                        {row.value}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
                THD_I = √(Σ I_h²) ÷ I₁ × ۱۰۰ و I_RMS = √(I₁² + Σ I_h²). این تحلیل اولیه است و
                جایگزین اندازه‌گیری با دستگاه تحلیل هارمونیک نیست.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
