import React, { useEffect, useState } from 'react';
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
import { ArrowRight, Zap } from 'lucide-react-native';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { NumericField } from '../../../components/NumericField';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { useToolPdf } from '../../../hooks/useToolPdf';
import { saveCalculationHistory } from '../../../services/history.service';
import {
  CAPACITOR_FORMULA_VERSION,
  calculateCapacitorBank,
  powerFactorFromPenalty,
  type CapacitorBankResult,
  type CapacitorNetwork,
} from '../../../services/capacitor.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import {
  CAPACITOR_DEFAULT_VOLTAGE,
  CAPACITOR_NETWORK_OPTIONS,
  buildCapacitorResultRows,
} from '../capacitor-shared';
import { useTheme } from '../../../../../core/theme/ThemeContext';

type BillResult = {
  bank: CapacitorBankResult;
  penaltyPercent: number;
};

export default function CapacitorBillScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.capacitor-from-bill');

  const [network, setNetwork] = useState<CapacitorNetwork>('single');
  const [voltage, setVoltage] = useState<string>(CAPACITOR_DEFAULT_VOLTAGE.single);
  const [frequency, setFrequency] = useState<string>('50');
  const [penalty, setPenalty] = useState<string>('');
  const [activePower, setActivePower] = useState<string>('');
  const [targetPowerFactor, setTargetPowerFactor] = useState<string>('0.95');

  const [result, setResult] = useState<BillResult | null>(null);

  useEffect(() => {
    setVoltage(CAPACITOR_DEFAULT_VOLTAGE[network]);
  }, [network]);

  useEffect(() => {
    setResult(null);
  }, [network, voltage, frequency, penalty, activePower, targetPowerFactor]);

  const handleCalculate = async () => {
    const voltageValue = parseNumber(voltage);
    const frequencyValue = parseNumber(frequency);
    const penaltyValue = parseNumber(penalty);
    const activePowerValue = parseNumber(activePower);
    const targetValue = parseNumber(targetPowerFactor);

    if (
      voltageValue === null ||
      frequencyValue === null ||
      penaltyValue === null ||
      activePowerValue === null ||
      targetValue === null
    ) {
      Alert.alert('ورودی نامعتبر', 'همه مقادیر را به صورت عددی وارد کنید.');
      return;
    }

    let calculatedPF: number;
    let bank: CapacitorBankResult;

    try {
      calculatedPF = powerFactorFromPenalty(penaltyValue);
      bank = calculateCapacitorBank({
        network,
        voltage: voltageValue,
        frequency: frequencyValue,
        activePower: activePowerValue * 1000,
        initialPowerFactor: calculatedPF,
        targetPowerFactor: targetValue,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در محاسبه', message);
      return;
    }

    setResult({ bank, penaltyPercent: penaltyValue });

    try {
      await saveCalculationHistory(
        'electrical.capacitor-from-bill',
        {
          network,
          voltage: voltageValue,
          frequency: frequencyValue,
          penaltyPercent: penaltyValue,
          activePower: activePowerValue * 1000,
          targetPowerFactor: targetValue,
        },
        { ...bank, calculatedPowerFactor: calculatedPF },
        { formulaVersion: CAPACITOR_FORMULA_VERSION }
      );
    } catch {
      // A history persistence failure must not hide a valid calculation result.
    }
  };

  const rows = result
    ? [
        { label: 'ضریب زیان قبض', value: `${formatNumber(result.penaltyPercent)} %` },
        {
          label: 'ضریب توان محاسبه‌شده از قبض',
          value: formatNumber(result.bank.initialPowerFactor, 3),
        },
        ...buildCapacitorResultRows(result.bank),
      ]
    : [];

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">خازن از قبض برق</Text>

        <ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf(
              result
                ? {
                    title: 'خازن از قبض برق',
                    sections: [
                      {
                        title: 'پارامترهای ورودی',
                        rows: [
                          { label: 'نوع شبکه', value: network === 'single' ? 'تک‌فاز' : 'سه‌فاز' },
                          { label: 'ضریب زیان قبض', value: `${penalty} %` },
                          { label: 'توان اکتیو بار P', value: `${activePower} kW` },
                          { label: 'ضریب توان هدف cos φ', value: targetPowerFactor },
                          { label: 'ولتاژ', value: `${voltage} V` },
                          { label: 'فرکانس', value: `${frequency} Hz` },
                        ],
                      },
                      { title: 'نتایج محاسبه', rows },
                    ],
                  }
                : null
            )
          }
        />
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
            ضریب توان فعلی از ضریب زیان درج‌شده روی قبض به دست می‌آید: cos φ = ۰٫۹ ÷ (۱ + ضریب
            زیان). سپس ظرفیت خازن لازم برای رسیدن به ضریب توان هدف محاسبه می‌شود.
          </Text>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={CAPACITOR_NETWORK_OPTIONS}
              selectedValue={network}
              onChange={(value) => setNetwork(value as CapacitorNetwork)}
            />
          </View>

          <NumericField
            label="ضریب زیان قبض (%)"
            hint="مثلاً 10 برای ۱۰٪"
            value={penalty}
            onChangeText={setPenalty}
            placeholder="مثلاً 10"
          />

          <NumericField
            label="توان اکتیو بار P (kW)"
            value={activePower}
            onChangeText={setActivePower}
            placeholder="مثلاً 100"
          />

          <NumericField
            label="ضریب توان هدف cos φ"
            value={targetPowerFactor}
            onChangeText={setTargetPowerFactor}
            placeholder="مثلاً 0.95"
          />

          <NumericField
            label="ولتاژ (V)"
            hint={network === 'single' ? 'ولتاژ مدار' : 'ولتاژ فاز-فاز'}
            value={voltage}
            onChangeText={setVoltage}
            placeholder={network === 'single' ? 'مثلاً 230' : 'مثلاً 400'}
          />

          <NumericField
            label="فرکانس (Hz)"
            value={frequency}
            onChangeText={setFrequency}
            placeholder="مثلاً 50"
          />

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
              <View className="rounded-2xl border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-900/20">
                <Text className="text-base font-bold text-green-700 dark:text-green-300">
                  نتیجه محاسبه
                </Text>

                <View className="mt-3 gap-2">
                  {rows.map((row) => (
                    <View
                      key={row.label}
                      className="flex-row items-center justify-between rounded-xl bg-white px-3 py-2.5 dark:bg-gray-900"
                    >
                      <Text className="text-[11px] text-gray-600 dark:text-gray-300">
                        {row.label}
                      </Text>
                      <Text className="text-base font-bold text-gray-900 dark:text-white">
                        {row.value}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                مثال فرمول قبض: ضریب زیان ۱۰٪ → cos φ = ۰٫۹ ÷ ۱٫۱ ≈ ۰٫۸۱۸. توان راکتیو جبرانی
                از Qc = P (tan φ₁ − tan φ₂) به دست می‌آید.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
