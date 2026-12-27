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

export default function CapacitorBankScreen() {
  const router = useRouter();
  const { printing, printPdf } = useToolPdf('electrical.capacitor-bank');

  const [network, setNetwork] = useState<CapacitorNetwork>('three');
  const [connection, setConnection] = useState<CapacitorConnection>('star');
  const [voltage, setVoltage] = useState<string>(CAPACITOR_DEFAULT_VOLTAGE.three);
  const [frequency, setFrequency] = useState<string>('50');
  const [activePower, setActivePower] = useState<string>('100');
  const [initialPowerFactor, setInitialPowerFactor] = useState<string>('0.8');
  const [targetPowerFactor, setTargetPowerFactor] = useState<string>('0.95');

  const [result, setResult] = useState<CapacitorBankResult | null>(null);

  // Switching network swaps the standard voltage; the user can overwrite it.
  useEffect(() => {
    setVoltage(CAPACITOR_DEFAULT_VOLTAGE[network]);
  }, [network]);

  // Any input change invalidates the previously displayed result.
  useEffect(() => {
    setResult(null);
  }, [network, connection, voltage, frequency, activePower, initialPowerFactor, targetPowerFactor]);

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

    const inputs = {
      network,
      connection,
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
        { label: 'توان راکتیو فعلی Q1', value: `${formatNumber(result.initialReactivePower / 1000)} kVAR` },
        { label: 'توان راکتیو باقی‌مانده Q2', value: `${formatNumber(result.targetReactivePower / 1000)} kVAR` },
        ...buildCapacitorResultRows(result),
      ]
    : [];

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader
        title="محاسبه بانک خازنی"
        onBack={() => router.back()}
        right={
          <ToolPdfButton
            busy={printing}
            onPress={() =>
              void printPdf(
                result
                  ? {
                      title: 'محاسبه بانک خازنی',
                      heroResult: {
                        label: 'توان راکتیو جبرانی موردنیاز',
                        value: formatNumber(result.compensationReactivePower / 1000, 2),
                        unit: 'kVAR',
                        note: `خازن‌بندی تجاری: ${commercialBankLabel(result)} · ظرفیت هر فاز: ${formatNumber(
                          result.capacitancePerPhase * 1e6,
                          1
                        )} µF — اتصال ${capacitorConnectionLabel(result.connection)}`,
                      },
                      sections: [
                        {
                          title: 'پارامترهای ورودی',
                          rows: [
                            { label: 'نوع شبکه', value: network === 'single' ? 'تک‌فاز' : 'سه‌فاز' },
                            { label: 'اتصال بانک', value: capacitorConnectionLabel(connection) },
                            { label: 'ولتاژ', value: `${voltage} V` },
                            { label: 'فرکانس', value: `${frequency} Hz` },
                            { label: 'توان اکتیو بار P', value: `${activePower} kW` },
                            { label: 'ضریب توان فعلی cos φ₁', value: initialPowerFactor },
                            { label: 'ضریب توان هدف cos φ₂', value: targetPowerFactor },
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
            با وارد کردن توان اکتیو و ضریب توان فعلی، توان راکتیو جبرانی، خازن‌بندی تجاری بر حسب
            کیلووار و ظرفیت میکروفاراد هر فاز (ستاره یا دلتا) محاسبه می‌شود.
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
            label="ولتاژ (V)"
            hint={network === 'single' ? 'ولتاژ مدار' : 'ولتاژ فاز-فاز'}
            value={voltage}
            onChangeText={setVoltage}
            placeholder={network === 'single' ? 'مثلاً 230' : 'مثلاً 400'}
          />

          <NumericField label="فرکانس (Hz)" value={frequency} onChangeText={setFrequency} placeholder="مثلاً 50" />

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
            className="mt-2 flex-row items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3.5"
            style={{ flexDirection: 'row' }}
          >
            <Zap size={18} color="#FFFFFF" />
            <Text className="text-lg font-extrabold text-white">محاسبه</Text>
          </TouchableOpacity>

          {result ? <CapacitorResultView bank={result} /> : null}

          <Text className="text-right text-xs font-semibold leading-6 text-black dark:text-white">
            روابط: Qc = P (tan φ₁ − tan φ₂)؛ برای اتصال ستاره C هر فاز = (Qc/3) / (2π f V_phase²) و
            برای دلتا C هر فاز = (Qc/3) / (2π f V_line²). جریان خط bank = Qc / (√۳ U) و در
            تک‌فاز Qc / U است.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
