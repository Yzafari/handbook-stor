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
import { Zap } from 'lucide-react-native';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { NumericField } from '../../../components/NumericField';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { ToolHeader } from '../../../components/ToolHeader';
import { useToolPdf } from '../../../hooks/useToolPdf';
import { saveCalculationHistory } from '../../../services/history.service';
import {
  CAPACITOR_FORMULA_VERSION,
  calculateCapacitorBank,
  powerFactorFromPenalty,
  type CapacitorBankResult,
  type CapacitorConnection,
  type CapacitorNetwork,
} from '../../../services/capacitor.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import {
  CAPACITOR_CONNECTION_OPTIONS,
  CAPACITOR_DEFAULT_VOLTAGE,
  CAPACITOR_NETWORK_OPTIONS,
  buildCapacitorResultRows,
  capacitorConnectionLabel,
  commercialBankLabel,
} from '../capacitor-shared';
import { CapacitorResultView } from '../CapacitorResultView';

type BillResult = {
  bank: CapacitorBankResult;
  penaltyPercent: number;
};

export default function CapacitorBillScreen() {
  const router = useRouter();
  const { printing, printPdf } = useToolPdf('electrical.capacitor-from-bill');

  const [network, setNetwork] = useState<CapacitorNetwork>('three');
  const [connection, setConnection] = useState<CapacitorConnection>('star');
  const [voltage, setVoltage] = useState<string>(CAPACITOR_DEFAULT_VOLTAGE.three);
  const [frequency, setFrequency] = useState<string>('50');
  const [penalty, setPenalty] = useState<string>('10');
  const [activePower, setActivePower] = useState<string>('100');
  const [targetPowerFactor, setTargetPowerFactor] = useState<string>('0.95');

  const [result, setResult] = useState<BillResult | null>(null);

  useEffect(() => {
    setVoltage(CAPACITOR_DEFAULT_VOLTAGE[network]);
  }, [network]);

  useEffect(() => {
    setResult(null);
  }, [network, connection, voltage, frequency, penalty, activePower, targetPowerFactor]);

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
        connection,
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
          connection,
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
      <ToolHeader
        title="خازن از قبض برق"
        onBack={() => router.back()}
        right={
          <ToolPdfButton
            busy={printing}
            onPress={() =>
              void printPdf(
                result
                  ? {
                      title: 'خازن از قبض برق',
                      heroResult: {
                        label: 'توان راکتیو جبرانی موردنیاز',
                        value: formatNumber(result.bank.compensationReactivePower / 1000, 2),
                        unit: 'kVAR',
                        note: `خازن‌بندی تجاری: ${commercialBankLabel(
                          result.bank
                        )} · ظرفیت هر فاز: ${formatNumber(
                          result.bank.capacitancePerPhase * 1e6,
                          1
                        )} µF — اتصال ${capacitorConnectionLabel(result.bank.connection)}`,
                      },
                      sections: [
                        {
                          title: 'پارامترهای ورودی',
                          rows: [
                            { label: 'نوع شبکه', value: network === 'single' ? 'تک‌فاز' : 'سه‌فاز' },
                            { label: 'اتصال بانک', value: capacitorConnectionLabel(connection) },
                            { label: 'ضریب زیان قبض', value: `${penalty} %` },
                            { label: 'توان اکتیو بار P', value: `${activePower} kW` },
                            { label: 'ضریب توان هدف cos φ', value: targetPowerFactor },
                            { label: 'ولتاژ', value: `${voltage} V` },
                            { label: 'فرکانس', value: `${frequency} Hz` },
                          ],
                        },
                        { title: 'جزئیات محاسبه', rows },
                      ],
                    }
                  : null
              )
            }
          />
        }
      />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-5 pb-32"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
            ضریب توان فعلی از ضریب زیان درج‌شده روی قبض به دست می‌آید: cos φ = ۰٫۹ ÷ (۱ + ضریب
            زیان). سپس توان راکتیو جبرانی، خازن‌بندی تجاری و ظرفیت هر فاز محاسبه می‌شود.
          </Text>

          <View className="gap-2">
            <Text className="text-right text-base font-bold text-black dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={CAPACITOR_NETWORK_OPTIONS}
              selectedValue={network}
              onChange={(value) => setNetwork(value as CapacitorNetwork)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-right text-base font-bold text-black dark:text-white">
              اتصال بانک خازنی
            </Text>
            <SegmentedControl
              options={CAPACITOR_CONNECTION_OPTIONS}
              selectedValue={connection}
              onChange={(value) => setConnection(value as CapacitorConnection)}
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

          <NumericField label="فرکانس (Hz)" value={frequency} onChangeText={setFrequency} placeholder="مثلاً 50" />

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="محاسبه"
            onPress={() => {
              void handleCalculate();
            }}
            className="mt-2 flex-row items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3.5"
            style={{ flexDirection: 'row' }}
          >
            <Zap size={18} color="#FFFFFF" />
            <Text className="text-lg font-extrabold text-white">محاسبه</Text>
          </TouchableOpacity>

          {result ? (
            <CapacitorResultView
              bank={result.bank}
              leadingRows={[
                { label: 'ضریب زیان قبض', value: `${formatNumber(result.penaltyPercent)} %` },
                {
                  label: 'ضریب توان محاسبه‌شده از قبض',
                  value: formatNumber(result.bank.initialPowerFactor, 3),
                },
              ]}
            />
          ) : null}

          <Text className="text-right text-xs font-semibold leading-6 text-black dark:text-white">
            مثال فرمول قبض: ضریب زیان ۱۰٪ → cos φ = ۰٫۹ ÷ ۱٫۱ ≈ ۰٫۸۱۸. توان راکتیو جبرانی از
            Qc = P (tan φ₁ − tan φ₂) به دست می‌آید.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
