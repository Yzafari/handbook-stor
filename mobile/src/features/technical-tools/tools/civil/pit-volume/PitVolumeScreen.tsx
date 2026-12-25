import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Plus, Printer, Table } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { SummaryRow } from '../../../components/SummaryRow';
import { AnimatedDiagramFrame } from '../../../components/AnimatedDiagram';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import {
  DEFAULT_PITS,
  buildPitCsv,
  createPit,
  defaultPoleDiameters,
  summarizePits,
  type PitSettings,
} from '../../../services/pit-volume.service';
import { formatNumber } from '../../../utils/numberInput';
import { PitSection } from './PitSection';
import { PitFormCard } from './PitFormCard';
import { numberOr, toForm, toPit, type PitForm } from './pitForm';
import { useTheme } from '../../../../../core/theme/ThemeContext';

export default function PitVolumeScreen() {
  const router = useRouter();
  const { isDark } = useTheme();

  const [pits, setPits] = useState<PitForm[]>(() =>
    DEFAULT_PITS.map((pit) => toForm({ ...pit }))
  );
  const [selected, setSelected] = useState(0);
  const [animated, setAnimated] = useState(true);
  const [printing, setPrinting] = useState(false);
  const { csvBusy, exportCsv } = useCsvExport();

  // Global settings, kept as text so every field stays editable while typing.
  const [soilSwell, setSoilSwell] = useState('1.25');
  const [materialWaste, setMaterialWaste] = useState('5');
  const [cementPerM3, setCementPerM3] = useState('400');
  const [sandPerM3, setSandPerM3] = useState('1');
  const [minStoneRatio, setMinStoneRatio] = useState('50');
  const [minMortarHeight, setMinMortarHeight] = useState('0.3');

  const settings: PitSettings = {
    soilSwell: numberOr(soilSwell, 1.25),
    materialWaste: numberOr(materialWaste, 5) / 100,
    cementPerMortarM3: numberOr(cementPerM3, 400),
    sandPerMortarM3: numberOr(sandPerM3, 1),
    minStoneRatio: numberOr(minStoneRatio, 50) / 100,
    minMortarHeight: numberOr(minMortarHeight, 0.3),
  };

  let totals = null;
  let calculationError: string | null = null;

  try {
    totals = summarizePits(pits.map(toPit), settings);
  } catch (error) {
    calculationError = error instanceof Error ? error.message : 'خطا در محاسبه';
  }

  const selectedIndex = Math.min(selected, pits.length - 1);
  const selectedRow = totals ? totals.rows[selectedIndex] : undefined;

  const updatePit = (index: number, patch: Partial<PitForm>) => {
    setPits((previous) =>
      previous.map((pit, pitIndex) => (pitIndex === index ? { ...pit, ...patch } : pit))
    );
  };

  const changePole = (index: number, poleLength: number, poleStrength: number) => {
    const diameters = defaultPoleDiameters(poleLength, poleStrength);

    updatePit(index, {
      poleLength,
      poleStrength,
      embedDepth: String(Number((0.1 * poleLength + 0.6).toFixed(2))),
      diameter1: String(diameters.diameter1),
      height1: String(diameters.height1),
      diameter2: String(diameters.diameter2),
      height2: String(diameters.height2),
    });
  };

  const addPit = () => {
    setPits((previous) => [...previous, toForm(createPit(12, 400, { name: 'چالهٔ جدید' }))]);
    setSelected(pits.length);
  };

  const removePit = (index: number) => {
    if (pits.length < 2) return;

    setPits((previous) => previous.filter((_, pitIndex) => pitIndex !== index));
    setSelected(0);
  };

  const handleCsv = () => {
    if (!totals) return;

    void exportCsv('pit-volume', (stamp) =>
      buildPitCsv(totals, settings, {
        title: 'گزارش حجم چاله قبل و بعد از نصب پایه',
        generatedAt: stamp,
      })
    );
  };

  const handlePrint = async () => {
    if (!totals) return;

    setPrinting(true);

    try {
      await printToolReport({
        title: 'محاسبه حجم چاله قبل و بعد از نصب پایه',
        subtitle: `${formatNumber(totals.count, 0)} چاله · کندن ${formatNumber(totals.excavation, 2)} m³`,
        sections: [
          {
            title: 'پارامترهای ورودی',
            rows: [
              { label: 'ضریب تورم خاک', value: formatNumber(settings.soilSwell, 2) },
              {
                label: 'اتلاف مصالح',
                value: `${formatNumber(settings.materialWaste * 100, 0)}٪`,
              },
              {
                label: 'سیمان هر m³ ملات',
                value: `${formatNumber(settings.cementPerMortarM3, 0)} kg`,
              },
              {
                label: 'ماسه هر m³ ملات',
                value: `${formatNumber(settings.sandPerMortarM3, 2)} m³`,
              },
              {
                label: 'حداقل ارتفاع سنگ لاشه',
                value: `${formatNumber(settings.minStoneRatio * 100, 0)}٪ عمق چاله`,
              },
              {
                label: 'حداقل ارتفاع ملات بالای چاله',
                value: `${formatNumber(settings.minMortarHeight, 2)} m`,
              },
            ],
          },
          ...totals.rows.map(({ pit, result }, index) => ({
            title: `چاله ${index + 1} — ${pit.name}`,
            note: `${pit.count} عدد · ${pit.poleLength} m / ${pit.poleStrength} daN`,
            rows: [
              {
                label: 'عمق / سطح چاله',
                value: `${formatNumber(result.depth, 2)} m / ${formatNumber(result.area, 2)} m²`,
              },
              {
                label: 'قطر پایه کف / تراز زمین',
                value: `${formatNumber(result.bottomDiameter, 3)} / ${formatNumber(result.groundDiameter, 3)} m`,
              },
              {
                label: 'شیب قطر tan α / زاویه',
                value: `${formatNumber(result.tan, 5)} / ${formatNumber(result.angle, 3)}°`,
              },
              { label: 'حجم کندن', value: `${formatNumber(result.excavation, 3)} m³` },
              {
                label: 'حجم پایه (سنگ / ملات)',
                value: `${formatNumber(result.poleVolume, 3)} (${formatNumber(result.poleInStone, 3)} / ${formatNumber(result.poleInMortar, 3)}) m³`,
              },
              {
                label: 'سنگ لاشه / ملات',
                value: `${formatNumber(result.stoneVolume, 3)} / ${formatNumber(result.mortarVolume, 3)} m³`,
              },
              {
                label: 'اختلاف شیب (سنگ + ملات)',
                value: `+${formatNumber(result.stoneTaperExtra, 3)} / +${formatNumber(result.mortarTaperExtra, 3)} m³`,
              },
              {
                label: 'فاصله پایه تا دیواره',
                value: `${formatNumber(result.gap, 2)} m`,
              },
              {
                label: 'وضعیت محاسبات',
                value: result.standard ? 'استاندارد' : 'غیراستاندارد',
                status: result.standard ? 'ok' : 'bad',
              },
              {
                label: 'تناسب ابعاد',
                value: result.fits ? 'مناسب' : 'نامناسب',
                status: result.fits ? 'ok' : 'bad',
              },
            ],
          })),
          {
            title: 'جمع حجم‌ها',
            rows: [
              { label: 'تعداد کل چاله', value: formatNumber(totals.count, 0) },
              { label: 'حجم کندن', value: `${formatNumber(totals.excavation, 3)} m³` },
              { label: 'حجم پایه', value: `${formatNumber(totals.poleVolume, 3)} m³` },
              { label: 'سنگ لاشه', value: `${formatNumber(totals.stoneVolume, 3)} m³` },
              { label: 'ملات', value: `${formatNumber(totals.mortarVolume, 3)} m³` },
              { label: 'اختلاف شیب', value: `${formatNumber(totals.taperExtra, 3)} m³` },
              { label: 'خاک تورم‌یافته', value: `${formatNumber(totals.looseSoil, 2)} m³` },
              {
                label: 'سنگ لاشه با اتلاف',
                value: `${formatNumber(totals.stoneWithWaste, 2)} m³`,
              },
              { label: 'ملات با اتلاف', value: `${formatNumber(totals.mortarWithWaste, 2)} m³` },
              { label: 'سیمان', value: `${formatNumber(totals.cement, 0)} kg` },
              { label: 'ماسه', value: `${formatNumber(totals.sand, 2)} m³` },
              { label: 'کیسهٔ ۵۰ کیلویی', value: `${formatNumber(totals.cementBags, 0)} کیسه` },
              {
                label: 'وضعیت محاسبات',
                value: totals.allStandard ? 'همه استاندارد' : 'دارای غیراستاندارد',
                status: totals.allStandard ? 'ok' : 'bad',
              },
            ],
          },
        ],
        notes: [
          '«اختلاف شیب» مصالح اضافه‌ای است که به‌دلیل باریک‌شدن پایه از کف تا تراز زمین نسبت به استوانه‌ای با قطر x لازم می‌شود.',
          'قطرهای پیش‌فرض تخمینی‌اند؛ قطر پایهٔ واقعی را در دو ارتفاع اندازه بگیرید و وارد کنید.',
        ],
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطای ناشناخته';
      Alert.alert('خطا در ساخت PDF', message);
    } finally {
      setPrinting(false);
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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">
          حجم چاله و مصالح پرکردن
        </Text>

        <View className="h-10 w-10" />
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-4 py-5 pb-10"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-right text-sm leading-6 text-gray-500 dark:text-gray-400">
            کندن: حجم کل چاله — نصب: سنگ لاشه پایین و ملات ماسه‌سیمان بالا، پس از کسر حجم پایهٔ
            مخروطی داخل چاله (با شیب واقعی قطر). همه نتایج با تغییر ورودی‌ها زنده به‌روز می‌شوند.
          </Text>

          <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <Text className="text-base font-bold text-gray-900 dark:text-white">تنظیمات کلی</Text>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <NumericField
                  label="ضریب تورم خاک"
                  value={soilSwell}
                  onChangeText={setSoilSwell}
                  placeholder="1.25"
                />
              </View>
              <View className="flex-1">
                <NumericField
                  label="اتلاف مصالح (٪)"
                  value={materialWaste}
                  onChangeText={setMaterialWaste}
                  placeholder="5"
                />
              </View>
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <NumericField
                  label="سیمان هر m³ ملات (kg)"
                  value={cementPerM3}
                  onChangeText={setCementPerM3}
                  placeholder="400"
                />
              </View>
              <View className="flex-1">
                <NumericField
                  label="ماسه هر m³ ملات (m³)"
                  value={sandPerM3}
                  onChangeText={setSandPerM3}
                  placeholder="1"
                />
              </View>
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <NumericField
                  label="حداقل سنگ لاشه (٪ عمق)"
                  value={minStoneRatio}
                  onChangeText={setMinStoneRatio}
                  placeholder="50"
                />
              </View>
              <View className="flex-1">
                <NumericField
                  label="حداقل ملات بالای چاله (m)"
                  value={minMortarHeight}
                  onChangeText={setMinMortarHeight}
                  placeholder="0.3"
                />
              </View>
            </View>
          </View>

          {selectedRow ? (
            <View className="gap-2">
              <AnimatedDiagramFrame variant="sweep" animated={animated}>
                <PitSection pit={selectedRow.pit} result={selectedRow.result} />
              </AnimatedDiagramFrame>

              <View className="flex-row items-center justify-between">
                <Text className="text-[10px] text-gray-500 dark:text-gray-400">
                  مقطع چاله: {selectedRow.pit.name}
                </Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={animated ? 'توقف انیمیشن' : 'پخش انیمیشن'}
                  onPress={() => setAnimated((previous) => !previous)}
                  className="rounded-lg bg-gray-100 px-2.5 py-1.5 dark:bg-gray-800"
                >
                  <Text className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
                    {animated ? '⏸ توقف انیمیشن' : '▶ پخش انیمیشن'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {pits.map((form, index) => (
            <PitFormCard
              key={form.key}
              form={form}
              index={index}
              total={pits.length}
              selected={index === selectedIndex}
              result={totals?.rows[index]?.result}
              settings={settings}
              onSelect={() => setSelected(index)}
              onChange={(patch) => updatePit(index, patch)}
              onPoleChange={(length, strength) => changePole(index, length, strength)}
              onRemove={() => removePit(index)}
            />
          ))}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="افزودن چاله"
            onPress={addPit}
            className="flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-blue-400 px-4 py-3"
          >
            <Plus size={18} color={isDark ? '#93C5FD' : '#1D4ED8'} />
            <Text className="text-base font-bold text-blue-700 dark:text-blue-300">افزودن چاله</Text>
          </TouchableOpacity>

          {calculationError ? (
            <Text className="text-right text-[11px] text-red-600 dark:text-red-400">
              {calculationError}
            </Text>
          ) : null}

          {totals ? (
            <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
              <Text className="mb-1 text-base font-bold text-gray-900 dark:text-white">
                جمع حجم‌ها
              </Text>

              <SummaryRow label="تعداد کل چاله" value={formatNumber(totals.count, 0)} />
              <SummaryRow label="حجم کندن" value={`${formatNumber(totals.excavation, 3)} m³`} />
              <SummaryRow label="حجم پایه" value={`${formatNumber(totals.poleVolume, 3)} m³`} />
              <SummaryRow label="سنگ لاشه" value={`${formatNumber(totals.stoneVolume, 3)} m³`} />
              <SummaryRow label="ملات" value={`${formatNumber(totals.mortarVolume, 3)} m³`} />
              <SummaryRow label="اختلاف شیب" value={`${formatNumber(totals.taperExtra, 3)} m³`} />
              <SummaryRow
                label="خاک تورم‌یافته"
                value={`${formatNumber(totals.looseSoil, 2)} m³`}
              />
              <SummaryRow
                label="سنگ لاشه با اتلاف"
                value={`${formatNumber(totals.stoneWithWaste, 2)} m³`}
              />
              <SummaryRow
                label="ملات با اتلاف"
                value={`${formatNumber(totals.mortarWithWaste, 2)} m³`}
              />
              <SummaryRow label="سیمان" value={`${formatNumber(totals.cement, 0)} kg`} />
              <SummaryRow label="ماسه" value={`${formatNumber(totals.sand, 2)} m³`} />
              <SummaryRow
                label="کیسهٔ ۵۰ کیلویی"
                value={`${formatNumber(totals.cementBags, 0)} کیسه`}
              />
              <SummaryRow
                label="وضعیت محاسبات"
                value={totals.allStandard ? 'همه استاندارد' : 'دارای غیراستاندارد'}
              />

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="دریافت PDF گزارش"
                disabled={printing}
                onPress={() => {
                  void handlePrint();
                }}
                className="mt-2 flex-row items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3.5"
                style={{ opacity: printing ? 0.6 : 1 }}
              >
                <Printer size={18} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">
                  {printing ? 'در حال ساخت PDF…' : 'پرینت / دریافت PDF گزارش'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="خروجی اکسل (CSV) حجم چاله"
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

          <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
            «اختلاف شیب» مصالح اضافه‌ای است که به‌دلیل باریک‌شدن پایه از کف تا تراز زمین نسبت به
            استوانه‌ای با قطر x لازم می‌شود. قطرهای پیش‌فرض تخمینی‌اند؛ قطر پایهٔ واقعی را در دو
            ارتفاع اندازه بگیرید و وارد کنید تا شیب (تانژانت)، قطر در کف و تراز زمین خودکار محاسبه
            شود.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}