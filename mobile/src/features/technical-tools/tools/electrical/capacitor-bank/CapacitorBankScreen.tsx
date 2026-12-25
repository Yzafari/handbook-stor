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

export default function CapacitorBankScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.capacitor-bank');

  const [network, setNetwork] = useState<CapacitorNetwork>('single');
  const [voltage, setVoltage] = useState<string>(CAPACITOR_DEFAULT_VOLTAGE.single);
  const [frequency, setFrequency] = useState<string>('50');
  const [activePower, setActivePower] = useState<string>('');
  const [initialPowerFactor, setInitialPowerFactor] = useState<string>('');
  const [targetPowerFactor, setTargetPowerFactor] = useState<string>('0.95');

  const [result, setResult] = useState<CapacitorBankResult | null>(null);

  // Switching network swaps the standard voltage; the user can overwrite it.
  useEffect(() => {
    setVoltage(CAPACITOR_DEFAULT_VOLTAGE[network]);
  }, [network]);

  // Any input change invalidates the previously displayed result.
  useEffect(() => {
    setResult(null);
  }, [network, voltage, frequency, activePower, initialPowerFactor, targetPowerFactor]);

  const handleCalculate = async () => {
    const voltageValue = parseNumber(voltage);
    const frequencyValue = parseNumber(frequency);
    const activePowerValue = parseNumber(activePower);
    const initialValue = parseNumber(initialPowerFactor);
    const targetValue = parseNumber(targetPowerFactor);

    if (
      voltageValue === null ||
      frequencyValue === null ||
      activePowerValue === null ||
      initialValue === null ||
      targetValue === null
    ) {
      Alert.alert('ورودی نامعتبر', 'همه مقادیر را به صورت عددی وارد کنید.');
      return;
    }

    // The screen takes kW; the service works in W.
    const inputs = {
      network,
      voltage: voltageValue,
      frequency: frequencyValue,
      activePower: activePowerValue * 1000,
      initialPowerFactor: initialValue,
      targetPowerFactor: targetValue,
    };

    let calculated: CapacitorBankResult;

    try {
      calculated = calculateCapacitorBank(inputs);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در محاسبه', message);
      return;
    }

    setResult(calculated);

    try {
      await saveCalculationHistory('electrical.capacitor-bank', inputs, calculated, {
        formulaVersion: CAPACITOR_FORMULA_VERSION,
      });
    } catch {
      // A history persistence failure must not hide a valid calculation result.
    }
  };

  const rows = result
    ? [
        { label: 'ضریب توان فعلی', value: formatNumber(result.initialPowerFactor, 3) },
        {
          label: 'توان راکتیو فعلی Q1',
          value: `${formatNumber(result.initialReactivePower / 1000)} kVAR`,
        },
        {
          label: 'توان راکتیو باقی‌مانده Q2',
          value: `${formatNumber(result.targetReactivePower / 1000)} kVAR`,
        },
        ...buildCapacitorResultRows(result),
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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">محاسبه بانک خازنی</Text>

        <ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf(
              result
                ? {
                    title: 'محاسبه بانک خازنی',
                    sections: [
                      {
                        title: 'پارامترهای ورودی',
                        rows: [
                          { label: 'نوع شبکه', value: network === 'single' ? 'تک‌فاز' : 'سه‌فاز' },
                          { label: 'ولتاژ', value: `${voltage} V` },
                          { label: 'فرکانس', value: `${frequency} Hz` },
                          { label: 'توان اکتیو بار P', value: `${activePower} kW` },
                          { label: 'ضریب توان فعلی cos φ₁', value: initialPowerFactor },
                          { label: 'ضریب توان هدف cos φ₂', value: targetPowerFactor },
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
            با وارد کردن توان اکتیو و ضریب توان فعلی، ظرفیت خازن لازم برای رسیدن به ضریب توان
            هدف و جریان بانک محاسبه می‌شود.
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

          <NumericField
            label="توان اکتیو بار P (kW)"
            value={activePower}
            onChangeText={setActivePower}
            placeholder="مثلاً 100"
          />

          <NumericField
            label="ضریب توان فعلی cos φ₁"
            value={initialPowerFactor}
            onChangeText={setInitialPowerFactor}
            placeholder="مثلاً 0.8"
          />

          <NumericField
            label="ضریب توان هدف cos φ₂"
            value={targetPowerFactor}
            onChangeText={setTargetPowerFactor}
            placeholder="مثلاً 0.95"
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
                روابط: Qc = P (tan φ₁ − tan φ₂) و C = Qc / (ω · U²) برای بانک ستاره. جریان هر
                خازن از Qc / (۳ · V_phase) و جریان خط بانک از Qc / (√۳ · U) محاسبه می‌شود؛ در
                اتصال ستاره این دو جریان برابرند.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
