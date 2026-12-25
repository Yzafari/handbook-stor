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
import { ArrowRight, Zap } from 'lucide-react-native';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { ResultDisplay } from '../../../components/ResultDisplay';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { useToolPdf } from '../../../hooks/useToolPdf';
import {
  calculateVoltageDrop,
  type VoltageDropResult,
} from '../../../services/calculator.service';
import { saveCalculationHistory } from '../../../services/history.service';
import { parseNumber, readOptionalNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';

type NetworkType = 'single' | 'three';
type InstallationMethod = 'cable' | 'overhead';
type ConductorMaterial = 'copper' | 'aluminum';

const NETWORK_OPTIONS: { label: string; value: NetworkType }[] = [
  { label: 'تک‌فاز', value: 'single' },
  { label: 'سه‌فاز', value: 'three' },
];

const METHOD_OPTIONS: { label: string; value: InstallationMethod }[] = [
  { label: 'کابل', value: 'cable' },
  { label: 'هوایی', value: 'overhead' },
];

const MATERIAL_OPTIONS: { label: string; value: ConductorMaterial }[] = [
  { label: 'مس', value: 'copper' },
  { label: 'آلومینیوم', value: 'aluminum' },
];



export default function VoltageDropScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.voltage-drop');

  const [networkType, setNetworkType] = useState<NetworkType>('single');
  const [installationMethod, setInstallationMethod] = useState<InstallationMethod>('cable');
  const [conductorMaterial, setConductorMaterial] = useState<ConductorMaterial>('copper');

  const [current, setCurrent] = useState<string>('');
  const [length, setLength] = useState<string>('');
  const [crossSection, setCrossSection] = useState<string>('');
  const [voltage, setVoltage] = useState<string>('');
  const [powerFactor, setPowerFactor] = useState<string>('');

  const [result, setResult] = useState<VoltageDropResult | null>(null);

  // Any input change invalidates the previously displayed result.
  useEffect(() => {
    setResult(null);
  }, [current, length, crossSection, voltage, powerFactor, networkType, installationMethod, conductorMaterial]);

  const handleCalculate = async () => {
    const currentValue = parseNumber(current);
    const lengthValue = parseNumber(length);
    const crossSectionValue = parseNumber(crossSection);
    const voltageValue = parseNumber(voltage);
    const powerFactorField = readOptionalNumber(powerFactor);

    if (
      currentValue === null ||
      lengthValue === null ||
      crossSectionValue === null ||
      voltageValue === null ||
      !powerFactorField.ok
    ) {
      Alert.alert(
        'ورودی نامعتبر',
        'جریان، طول مسیر، سطح مقطع و ولتاژ را عددی وارد کنید و ضریب توان، اگر وارد می‌شود، عددی باشد.'
      );
      return;
    }

    const powerFactorValue = powerFactorField.value ?? 1;

    if (currentValue <= 0 || lengthValue <= 0 || crossSectionValue <= 0 || voltageValue <= 0) {
      Alert.alert(
        'ورودی نامعتبر',
        'جریان، طول مسیر، سطح مقطع و ولتاژ باید بزرگ‌تر از صفر باشند.'
      );
      return;
    }

    if (powerFactorValue <= 0 || powerFactorValue > 1) {
      Alert.alert('ورودی نامعتبر', 'ضریب توان باید عددی بین ۰ و ۱ باشد.');
      return;
    }

    const inputs = {
      current: currentValue,
      length: lengthValue,
      crossSection: crossSectionValue,
      voltage: voltageValue,
      powerFactor: powerFactorValue,
      phase: networkType,
      material: conductorMaterial,
      method: installationMethod,
    };

    let calculated: VoltageDropResult;

    try {
      calculated = calculateVoltageDrop(inputs);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در محاسبه', message);
      return;
    }

    setResult(calculated);

    try {
      await saveCalculationHistory('electrical.voltage-drop', inputs, calculated);
    } catch {
      // A history persistence failure must not hide a valid calculation result.
    }
  };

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">افت ولتاژ</Text>

        <ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf(
              result
                ? {
                    title: 'افت ولتاژ',
                    sections: [
                      {
                        title: 'پارامترهای ورودی',
                        rows: [
                          { label: 'نوع شبکه', value: networkType === 'single' ? 'تک‌فاز' : 'سه‌فاز' },
                          { label: 'روش اجرا', value: installationMethod === 'cable' ? 'کابل' : 'هوایی' },
                          { label: 'جنس هادی', value: conductorMaterial === 'copper' ? 'مس' : 'آلومینیوم' },
                          { label: 'جریان عبوری', value: `${current} A` },
                          { label: 'طول مسیر', value: `${length} m` },
                          { label: 'سطح مقطع هادی', value: `${crossSection} mm²` },
                          { label: 'ولتاژ', value: `${voltage} V` },
                          { label: 'ضریب توان', value: `${powerFactor || '1'}` },
                        ],
                      },
                      {
                        title: 'نتایج محاسبه',
                        rows: [
                          { label: 'افت ولتاژ', value: `${result.deltaV} V` },
                          { label: 'درصد افت ولتاژ', value: `${result.percent}%` },
                          { label: 'وضعیت', value: result.status, status: result.status === 'مجاز' ? 'ok' : 'bad' },
                          { label: 'مقاومت هادی', value: `${result.resistancePerKm} Ω/km` },
                          { label: 'راکتانس هادی', value: `${result.reactancePerKm} Ω/km` },
                          { label: 'حداکثر افت مجاز', value: `${result.maxAllowedPercent}%` },
                        ],
                      },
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
          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={NETWORK_OPTIONS}
              selectedValue={networkType}
              onChange={(value) => setNetworkType(value as NetworkType)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">روش اجرا</Text>
            <SegmentedControl
              options={METHOD_OPTIONS}
              selectedValue={installationMethod}
              onChange={(value) => setInstallationMethod(value as InstallationMethod)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">جنس هادی</Text>
            <SegmentedControl
              options={MATERIAL_OPTIONS}
              selectedValue={conductorMaterial}
              onChange={(value) => setConductorMaterial(value as ConductorMaterial)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">
              جریان عبوری (آمپر)
            </Text>
            <TextInput
              value={current}
              onChangeText={setCurrent}
              keyboardType="numeric"
              placeholder="مثلاً 25"
              placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
              className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">
              طول مسیر (متر)
            </Text>
            <TextInput
              value={length}
              onChangeText={setLength}
              keyboardType="numeric"
              placeholder="مثلاً 50"
              placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
              className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">
              سطح مقطع هادی (میلی‌متر مربع)
            </Text>
            <TextInput
              value={crossSection}
              onChangeText={setCrossSection}
              keyboardType="numeric"
              placeholder="مثلاً 25"
              placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
              className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">ولتاژ (ولت)</Text>
            <TextInput
              value={voltage}
              onChangeText={setVoltage}
              keyboardType="numeric"
              placeholder={networkType === 'single' ? 'مثلاً 220' : 'مثلاً 380'}
              placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
              className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">
              ضریب توان (اختیاری، پیش‌فرض ۱)
            </Text>
            <TextInput
              value={powerFactor}
              onChangeText={setPowerFactor}
              keyboardType="numeric"
              placeholder="مثلاً 0.9"
              placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
              className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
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

          {result ? <ResultDisplay result={result} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
