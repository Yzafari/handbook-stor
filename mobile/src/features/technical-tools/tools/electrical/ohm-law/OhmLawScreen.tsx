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
import { saveCalculationHistory } from '../../../services/history.service';
import {
  MEDIUM_VOLTAGE_PRESETS,
  OHM_LAW_DEFAULT_VOLTAGE,
  OHM_LAW_FORMULA_VERSION,
  calculateOhmLaw,
  formatImpedanceCartesian,
  formatImpedancePolar,
  type OhmLawInputs,
  type OhmLawLoadType,
  type OhmLawNetwork,
  type OhmLawResult,
  type OhmLawVoltageReference,
} from '../../../services/ohm-law.service';
import { readOptionalNumber } from '../../../utils/numberInput';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { HeroResultCard } from '../../../components/HeroResultCard';
import { useToolPdf } from '../../../hooks/useToolPdf';
import { useTheme } from '../../../../../core/theme/ThemeContext';

import { ToolHeader } from '../../../components/ToolHeader';
const NETWORK_OPTIONS: { label: string; value: OhmLawNetwork }[] = [
  { label: 'تک‌فاز', value: 'single' },
  { label: 'سه‌فاز', value: 'three' },
  { label: 'فشار متوسط', value: 'medium' },
];

const MEDIUM_OPTIONS: { label: string; value: string }[] = MEDIUM_VOLTAGE_PRESETS.map((voltage) => ({
  label: `${voltage / 1000} kV`,
  value: String(voltage),
}));

const REFERENCE_OPTIONS: { label: string; value: OhmLawVoltageReference }[] = [
  { label: 'فاز-فاز', value: 'lineToLine' },
  { label: 'فاز-نول', value: 'lineToNeutral' },
];

const LOAD_OPTIONS: { label: string; value: OhmLawLoadType }[] = [
  { label: 'سلفی (پس‌فاز)', value: 'inductive' },
  { label: 'خازنی (پیش‌فاز)', value: 'capacitive' },
];

type ResultRow = {
  label: string;
  value: string;
  derived?: boolean;
};

function formatVoltage(value: number, network: OhmLawNetwork): string {
  if (network === 'medium') {
    return `${Number((value / 1000).toFixed(3))} kV`;
  }

  return `${Number(value.toFixed(2))} V`;
}

function formatPower(value: number, unit: 'W' | 'VAR' | 'VA', network: OhmLawNetwork): string {
  const sign = value < 0 ? '−' : '';

  if (network === 'medium') {
    return `${sign}${Number((Math.abs(value) / 1000).toFixed(2))} k${unit}`;
  }

  return `${sign}${Number(Math.abs(value).toFixed(2))} ${unit}`;
}

function buildResultRows(result: OhmLawResult): ResultRow[] {
  const rows: ResultRow[] = [
    {
      label: result.network === 'single' ? 'ولتاژ مدار' : 'ولتاژ فاز-فاز',
      value: formatVoltage(result.voltageLineToLine, result.network),
      derived: result.computed.voltage,
    },
  ];

  if (result.network !== 'single') {
    rows.push({
      label: 'ولتاژ فاز-نول',
      value: formatVoltage(result.voltageLineToNeutral, result.network),
      derived: result.computed.voltage,
    });
  }

  rows.push(
    {
      label: 'جریان',
      value: `${Number(result.current.toFixed(3))} A`,
      derived: result.computed.current,
    },
    { label: 'امپدانس |Z|', value: `${Number(result.impedanceMagnitude.toFixed(4))} Ω` },
    {
      label: 'مقاومت R',
      value: `${Number(result.resistance.toFixed(4))} Ω`,
      derived: result.computed.resistance,
    },
    {
      label: 'راکتانس X',
      value: `${Number(result.reactance.toFixed(4))} Ω`,
      derived: result.computed.reactance,
    },
    { label: 'شکل دکارتی', value: formatImpedanceCartesian(result.resistance, result.reactance) },
    {
      label: 'شکل قطبی',
      value: formatImpedancePolar(result.impedanceMagnitude, result.impedanceAngleDeg),
    },
    {
      label: 'ضریب توان cos φ',
      value: Number(result.powerFactor.toFixed(4)).toString(),
      derived: result.computed.powerFactor,
    },
    { label: 'زاویه امپدانس', value: `${Number(result.impedanceAngleDeg.toFixed(2))}°` },
    {
      label: 'توان ظاهری S',
      value: formatPower(result.apparentPower, 'VA', result.network),
      derived: result.computed.apparentPower,
    },
    {
      label: 'توان اکتیو P',
      value: formatPower(result.activePower, 'W', result.network),
      derived: result.computed.activePower,
    },
    {
      label: 'توان راکتیو Q',
      value: formatPower(result.reactivePower, 'VAR', result.network),
      derived: result.computed.reactivePower,
    }
  );

  return rows;
}

export default function OhmLawScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.ohm-law');

  const [network, setNetwork] = useState<OhmLawNetwork>('single');
  const [mediumVoltage, setMediumVoltage] = useState<number>(MEDIUM_VOLTAGE_PRESETS[0]);
  const [voltageReference, setVoltageReference] = useState<OhmLawVoltageReference>('lineToLine');
  const [loadType, setLoadType] = useState<OhmLawLoadType>('inductive');

  const [voltage, setVoltage] = useState<string>(String(OHM_LAW_DEFAULT_VOLTAGE.single));
  const [current, setCurrent] = useState<string>('');
  const [resistance, setResistance] = useState<string>('');
  const [reactance, setReactance] = useState<string>('');
  const [activePower, setActivePower] = useState<string>('');
  const [reactivePower, setReactivePower] = useState<string>('');
  const [apparentPower, setApparentPower] = useState<string>('');
  const [powerFactor, setPowerFactor] = useState<string>('');

  const [result, setResult] = useState<OhmLawResult | null>(null);

  const showReferenceSelector = network !== 'single';
  const powerUnit = network === 'medium' ? 'kW' : 'W';
  const reactiveUnit = network === 'medium' ? 'kVAR' : 'VAR';
  const apparentUnit = network === 'medium' ? 'kVA' : 'VA';

  // Prefill the standard voltage of the selected network, in the selected
  // reference. The user can still overwrite it.
  useEffect(() => {
    const preset = network === 'medium' ? mediumVoltage : OHM_LAW_DEFAULT_VOLTAGE[network];

    setVoltage(
      String(
        showReferenceSelector && voltageReference === 'lineToNeutral'
          ? Math.round(preset / Math.sqrt(3))
          : preset
      )
    );
  }, [network, mediumVoltage, voltageReference]);

  // Any input change invalidates the previously displayed result.
  useEffect(() => {
    setResult(null);
  }, [
    voltage,
    current,
    resistance,
    reactance,
    activePower,
    reactivePower,
    apparentPower,
    powerFactor,
    network,
    mediumVoltage,
    voltageReference,
    loadType,
  ]);

  const handleCalculate = async () => {
    const fields = {
      voltage: readOptionalNumber(voltage),
      current: readOptionalNumber(current),
      resistance: readOptionalNumber(resistance),
      reactance: readOptionalNumber(reactance),
      activePower: readOptionalNumber(activePower),
      reactivePower: readOptionalNumber(reactivePower),
      apparentPower: readOptionalNumber(apparentPower),
      powerFactor: readOptionalNumber(powerFactor),
    };

    if (Object.values(fields).some((field) => !field.ok)) {
      Alert.alert('ورودی نامعتبر', 'مقادیر واردشده باید عددی باشند یا خالی بمانند.');
      return;
    }

    // Medium-voltage powers are entered in kW/kVAR/kVA and converted to W here.
    const powerScale = network === 'medium' ? 1000 : 1;

    const inputs: OhmLawInputs = {
      network,
      voltageReference: showReferenceSelector ? voltageReference : 'lineToNeutral',
      loadType,
      voltage: fields.voltage.value,
      current: fields.current.value,
      resistance: fields.resistance.value,
      reactance: fields.reactance.value,
      activePower:
        fields.activePower.value === null ? null : fields.activePower.value * powerScale,
      reactivePower:
        fields.reactivePower.value === null ? null : fields.reactivePower.value * powerScale,
      apparentPower:
        fields.apparentPower.value === null ? null : fields.apparentPower.value * powerScale,
      powerFactor: fields.powerFactor.value,
    };

    let calculated: OhmLawResult;

    try {
      calculated = calculateOhmLaw(inputs);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در محاسبه', message);
      return;
    }

    setResult(calculated);

    try {
      await saveCalculationHistory(
        'electrical.ohm-law',
        inputs,
        {
          voltageLineToLine: calculated.voltageLineToLine,
          voltageLineToNeutral: calculated.voltageLineToNeutral,
          current: calculated.current,
          impedanceMagnitude: calculated.impedanceMagnitude,
          impedanceAngleDeg: calculated.impedanceAngleDeg,
          resistance: calculated.resistance,
          reactance: calculated.reactance,
          powerFactor: calculated.powerFactor,
          apparentPower: calculated.apparentPower,
          activePower: calculated.activePower,
          reactivePower: calculated.reactivePower,
        },
        { formulaVersion: OHM_LAW_FORMULA_VERSION }
      );
    } catch {
      // A history persistence failure must not hide a valid calculation result.
    }
  };

  const rows = result ? buildResultRows(result) : [];

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title={"قانون اهم و توان"} onBack={() => router.back()} right={<ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf(
              result
                ? {
                    title: 'قانون اهم و توان',
                    sections: [
                      {
                        title: 'پارامترهای ورودی',
                        rows: [
                          { label: 'نوع شبکه', value: network === 'single' ? 'تک‌فاز' : network === 'three' ? 'سه‌فاز' : 'فشار متوسط' },
                          { label: 'مرجع ولتاژ', value: voltageReference === 'lineToLine' ? 'فاز-فاز' : 'فاز-نول' },
                          { label: 'نوع بار', value: loadType === 'inductive' ? 'سلفی' : 'خازنی' },
                          { label: 'ولتاژ', value: `${voltage} V` },
                          { label: 'جریان', value: current ? `${current} A` : '—' },
                          { label: 'مقاومت R', value: resistance ? `${resistance} Ω` : '—' },
                          { label: 'راکتانس X', value: reactance ? `${reactance} Ω` : '—' },
                          { label: 'توان اکتیو P', value: activePower ? `${activePower}` : '—' },
                          { label: 'توان راکتیو Q', value: reactivePower ? `${reactivePower}` : '—' },
                          { label: 'توان ظاهری S', value: apparentPower ? `${apparentPower}` : '—' },
                          { label: 'ضریب توان cos φ', value: powerFactor ? powerFactor : '—' },
                        ],
                      },
                      { title: 'نتایج محاسبه', rows: rows.map((row) => ({ label: row.label, value: row.value })) },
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
            هر مقداری را که در دست دارید وارد کنید و بقیه را خالی بگذارید؛ برنامه کمیت‌های
            باقی‌مانده را از قانون اهم و روابط توان محاسبه می‌کند.
          </Text>

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">نوع شبکه</Text>
            <SegmentedControl
              options={NETWORK_OPTIONS}
              selectedValue={network}
              onChange={(value) => setNetwork(value as OhmLawNetwork)}
            />
          </View>

          {network === 'medium' ? (
            <View className="gap-2">
              <Text className="text-base font-extrabold text-black dark:text-white">
                سطح ولتاژ فشار متوسط
              </Text>
              <SegmentedControl
                options={MEDIUM_OPTIONS}
                selectedValue={String(mediumVoltage)}
                onChange={(value) => setMediumVoltage(Number(value))}
              />
            </View>
          ) : null}

          {showReferenceSelector ? (
            <View className="gap-2">
              <Text className="text-base font-extrabold text-black dark:text-white">
                مبنای ولتاژ ورودی
              </Text>
              <SegmentedControl
                options={REFERENCE_OPTIONS}
                selectedValue={voltageReference}
                onChange={(value) => setVoltageReference(value as OhmLawVoltageReference)}
              />
            </View>
          ) : null}

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">نوع بار</Text>
            <SegmentedControl
              options={LOAD_OPTIONS}
              selectedValue={loadType}
              onChange={(value) => setLoadType(value as OhmLawLoadType)}
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">ولتاژ و جریان</Text>
            <NumericField
              label="ولتاژ (V)"
              value={voltage}
              onChangeText={setVoltage}
              placeholder={network === 'medium' ? 'مثلاً 20000' : 'مثلاً 230'}
            />
            <NumericField
              label="جریان (A)"
              value={current}
              onChangeText={setCurrent}
              placeholder="مثلاً 25"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">
              مقاومت و راکتانس
            </Text>
            <NumericField
              label="مقاومت R (Ω)"
              value={resistance}
              onChangeText={setResistance}
              placeholder="مثلاً 20"
            />
            <NumericField
              label="قدرمطلق راکتانس X (Ω)"
              value={reactance}
              onChangeText={setReactance}
              placeholder="مثلاً 10"
            />
          </View>

          <View className="gap-2">
            <Text className="text-base font-extrabold text-black dark:text-white">توان</Text>
            <NumericField
              label={`توان اکتیو P (${powerUnit})`}
              value={activePower}
              onChangeText={setActivePower}
              placeholder={network === 'medium' ? 'مثلاً 1000' : 'مثلاً 5000'}
            />
            <NumericField
              label={`قدرمطلق توان راکتیو Q (${reactiveUnit})`}
              value={reactivePower}
              onChangeText={setReactivePower}
              placeholder="مثلاً 3000"
            />
            <NumericField
              label={`توان ظاهری S (${apparentUnit})`}
              value={apparentPower}
              onChangeText={setApparentPower}
              placeholder="مثلاً 6000"
            />
          </View>

          <NumericField
            label="ضریب توان cos φ (خالی = محاسبه خودکار)"
            value={powerFactor}
            onChangeText={setPowerFactor}
            placeholder="مثلاً 0.9"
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
              <HeroResultCard
                label="جریان مدار"
                value={`${Number(result.current.toFixed(3))}`}
                unit="A"
                note={result.loadType === 'inductive' ? 'بار سلفی (پس‌فاز)' : 'بار خازنی (پیش‌فاز)'}
                subvalues={[
                  {
                    label: result.network === 'single' ? 'ولتاژ مدار' : 'ولتاژ فاز-فاز',
                    value: formatVoltage(result.voltageLineToLine, result.network),
                  },
                  { label: 'امپدانس |Z|', value: `${Number(result.impedanceMagnitude.toFixed(4))} Ω` },
                  { label: 'ضریب توان cos φ', value: Number(result.powerFactor.toFixed(4)).toString() },
                ]}
              />

              <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <Text className="mb-1 text-right text-base font-extrabold text-black dark:text-white">
                  جزئیات محاسبه
                </Text>
                {rows.map((row) => (
                  <View
                    key={row.label}
                    className="flex-row items-center justify-between gap-2 border-b border-gray-200 py-2.5 dark:border-gray-700"
                    style={{ flexDirection: 'row' }}
                  >
                    <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white">
                      {row.label}{row.derived ? ' (محاسبه‌شده)' : ''}
                    </Text>
                    <Text className="text-base font-extrabold text-black dark:text-white">
                      {row.value}
                    </Text>
                  </View>
                ))}
              </View>

              {result.assumptions.length > 0 ? (
                <View className="rounded-2xl border border-amber-600 bg-amber-50 p-4 dark:border-amber-400 dark:bg-amber-950/40">
                  <Text className="text-base font-extrabold text-black dark:text-white">
                    فرض‌های محاسبه
                  </Text>
                  {result.assumptions.map((assumption) => (
                    <Text
                      key={assumption}
                      className="mt-1 text-sm font-semibold leading-6 text-black dark:text-white"
                    >
                      • {assumption}
                    </Text>
                  ))}
                </View>
              ) : null}

              <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
                توان راکتیو و راکتانس برای بار سلفی مثبت و برای بار خازنی منفی گزارش می‌شوند.
                راکتانس ورودی به‌صورت قدرمطلق در نظر گرفته می‌شود.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
