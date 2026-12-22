import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { ArrowRight, FileDown, Plus, Save, Table, Trash2 } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { ChoiceChips, type Choice } from '../../../components/ChoiceChips';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { SummaryRow } from '../../../components/SummaryRow';
import { printToolReport } from '../../../services/pdfReport.service';
import { useCsvExport } from '../../../hooks/useCsvExport';
import {
  listWeightsHistory,
  loadWeightDraft,
  saveWeightDraft,
  saveWeightsHistory,
  type WeightHistoryEntry,
} from '../../../services/network-weights-history.service';
import {
  ANGLES,
  INSULATORS,
  STEEL_SECTIONS,
  WEIGHT_NOTES,
  buildWeightsCsv,
  buildWeightsReportPayload,
  calculateAngle,
  calculateFastener,
  calculateInsulator,
  calculateSquareWasher,
  calculateSteelMember,
  fastenerCatalogueCount,
  fastenerLengths,
  fastenerSizes,
  insulatorGroups,
  summarizeWeights,
  type FastenerKind,
  type WeightLineItem,
} from '../../../services/network-weights.service';
import { formatNumber, parseNumber } from '../../../utils/numberInput';
import { useAuth } from '../../../../../core/auth/AuthContext';
import { useTheme } from '../../../../../core/theme/ThemeContext';
import { getUi } from '../../../../../core/theme/gridhandUi';

type Category = 'insulator' | 'angle' | 'steel' | 'fastener' | 'washer';

const CATEGORIES: Choice<Category>[] = [
  { label: 'مقره', value: 'insulator' },
  { label: 'نبشی', value: 'angle' },
  { label: 'ناودانی / تسمه / میلگرد', value: 'steel' },
  { label: 'پیچ و مهره', value: 'fastener' },
  { label: 'واشر چهارگوش', value: 'washer' },
];

const GALVANIZE_OPTIONS: Choice<'yes' | 'no'>[] = [
  { label: 'گالوانیزه', value: 'yes' },
  { label: 'بدون پوشش', value: 'no' },
];

const FASTENER_KINDS: Choice<FastenerKind>[] = [
  { label: 'پیچ شش‌گوش', value: 'bolt' },
  { label: 'پیچ دوسر رزوه', value: 'stud' },
  { label: 'مهره', value: 'nut' },
  { label: 'واشر گرد', value: 'washer' },
];

const FASTENER_KIND_TEXT: Record<FastenerKind, string> = {
  bolt: 'پیچ شش‌گوش',
  stud: 'پیچ دوسر رزوه',
  nut: 'مهره',
  washer: 'واشر گرد',
};

let itemSeed = 0;

/** Fresh ids keep React keys unique after a restore or a reload. */
function reseed(items: WeightLineItem[]): WeightLineItem[] {
  return items.map(item => ({ ...item, id: `w-${++itemSeed}` }));
}

function formatSavedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('fa-IR');
}

function readQuantity(value: string): number {
  const parsed = parseNumber(value);
  if (parsed === null || parsed <= 0) throw new Error('تعداد باید عددی بزرگ‌تر از صفر باشد.');
  return parsed;
}

function readLength(value: string, label: string): number {
  const parsed = parseNumber(value);
  if (parsed === null || parsed <= 0) throw new Error(`${label} باید عددی بزرگ‌تر از صفر باشد.`);
  return parsed;
}

export default function NetworkWeightsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const owner = user?.id ?? 'guest';
  const { isDark } = useTheme();
  const ui = getUi(isDark);

  const [category, setCategory] = useState<Category>('insulator');
  const [galvanize, setGalvanize] = useState<'yes' | 'no'>('yes');

  const groups = useMemo(() => insulatorGroups(), []);
  const [insulatorGroup, setInsulatorGroup] = useState(groups[0]);
  const [model, setModel] = useState(INSULATORS.find(item => item.group === groups[0])?.model ?? INSULATORS[0].model);
  const [quantity, setQuantity] = useState('1');

  const [angleSection, setAngleSection] = useState(ANGLES[3].section);
  const [angleLength, setAngleLength] = useState('1');

  const [steelSection, setSteelSection] = useState(STEEL_SECTIONS[1].section);
  const [steelLength, setSteelLength] = useState('1');

  const [fastenerKind, setFastenerKind] = useState<FastenerKind>('bolt');
  const [fastenerSize, setFastenerSize] = useState(fastenerSizes('bolt')[0]);
  const [fastenerLength, setFastenerLength] = useState(fastenerLengths('bolt', fastenerSizes('bolt')[0])[0]);
  const [fastenerQuantity, setFastenerQuantity] = useState('1');

  const [washerSide, setWasherSide] = useState('50');
  const [washerThickness, setWasherThickness] = useState('5');
  const [washerHole, setWasherHole] = useState('12');
  const [washerQuantity, setWasherQuantity] = useState('1');

  const [items, setItems] = useState<WeightLineItem[]>([]);
  const [error, setError] = useState('');
  const { csvBusy, exportCsv } = useCsvExport(setError);
  const [notice, setNotice] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [history, setHistory] = useState<WeightHistoryEntry[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);

  const isGalvanized = galvanize === 'yes';

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await listWeightsHistory(owner));
    } catch {
      setHistory([]);
    }
  }, [owner]);

  // The working list is restored from the local store, so leaving the screen
  // no longer throws away a bill that was being built.
  useEffect(() => {
    let active = true;

    loadWeightDraft(owner)
      .then(stored => {
        if (!active || stored.length === 0) return;
        setItems(reseed(stored));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [owner]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    if (!hydrated) return;

    const timer = setTimeout(() => {
      void saveWeightDraft(owner, items).catch(() => {});
    }, 300);

    return () => clearTimeout(timer);
  }, [items, hydrated, owner]);

  const saveToHistory = async () => {
    if (!items.length || historyBusy) return;

    setHistoryBusy(true);
    try {
      await saveWeightsHistory(owner, items);
      setNotice('فهرست در تاریخچه ذخیره شد.');
      await refreshHistory();
    } catch {
      setNotice('ذخیره در تاریخچه ناموفق بود.');
    } finally {
      setHistoryBusy(false);
    }
  };

  const restoreEntry = async (entry: WeightHistoryEntry) => {
    if (historyBusy || entry.items.length === 0) return;

    setHistoryBusy(true);
    const previous = items;
    try {
      setItems(reseed(entry.items));
      setError('');

      if (previous.length) {
        await saveWeightsHistory(owner, previous);
        setNotice('نسخهٔ ذخیره‌شده بازگردانی شد و فهرست قبلی در تاریخچه ماند.');
      } else {
        setNotice('نسخهٔ ذخیره‌شده بازگردانی شد.');
      }

      await refreshHistory();
    } catch {
      setNotice('بازگردانی نسخهٔ ذخیره‌شده ناموفق بود.');
    } finally {
      setHistoryBusy(false);
    }
  };

  const groupModels = useMemo(
    () => INSULATORS.filter(item => item.group === insulatorGroup),
    [insulatorGroup]
  );
  const sizes = useMemo(() => fastenerSizes(fastenerKind), [fastenerKind]);
  const lengths = useMemo(
    () => (fastenerKind === 'bolt' || fastenerKind === 'stud' ? fastenerLengths(fastenerKind, fastenerSize) : []),
    [fastenerKind, fastenerSize]
  );
  const kindCatalogueCount = useMemo(() => fastenerCatalogueCount(fastenerKind), [fastenerKind]);
  const sizeCatalogueCount = useMemo(
    () => fastenerCatalogueCount(fastenerKind, fastenerSize),
    [fastenerKind, fastenerSize]
  );

  const changeInsulatorGroup = (group: string) => {
    setInsulatorGroup(group);
    const first = INSULATORS.find(item => item.group === group);
    if (first) setModel(first.model);
  };

  const changeFastenerKind = (kind: FastenerKind) => {
    setFastenerKind(kind);
    const nextSizes = fastenerSizes(kind);
    setFastenerSize(nextSizes[0]);
    const nextLengths = fastenerLengths(kind, nextSizes[0]);
    setFastenerLength(nextLengths[0] ?? 0);
  };

  const changeFastenerSize = (size: (typeof sizes)[number]) => {
    setFastenerSize(size);
    const nextLengths = fastenerLengths(fastenerKind, size);
    if (nextLengths.length && !nextLengths.includes(fastenerLength)) {
      setFastenerLength(nextLengths[0]);
    }
  };

  const selectedInsulator = useMemo(
    () => INSULATORS.find(item => item.model === model) ?? null,
    [model]
  );

  const selectedSteel = useMemo(
    () => STEEL_SECTIONS.find(item => item.section === steelSection) ?? null,
    [steelSection]
  );

  const addItem = () => {
    try {
      let entry: WeightLineItem;

      if (category === 'insulator') {
        const qty = readQuantity(quantity);
        const result = calculateInsulator({ model, quantity: qty });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${result.model} × ${formatNumber(qty)}`,
          detail: `وزن واحد ${formatNumber(result.unitMassKg, 3)} kg${
            result.volumeCm3 == null ? ' · بدون ابعاد ثبت‌شده' : ` · حجم ${formatNumber(result.volumeCm3, 1)} cm³`
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'insulator',
        };
      } else if (category === 'angle') {
        const qty = readQuantity(quantity);
        const result = calculateAngle({
          section: angleSection,
          lengthM: readLength(angleLength, 'طول'),
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `نبشی ${result.section} × ${formatNumber(qty)}`,
          detail: `طول ${formatNumber(result.lengthM, 2)} m · ${formatNumber(result.unitMassKgPerM, 3)} kg/m${
            isGalvanized ? ' گالوانیزه' : ' بدون پوشش'
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'steel',
        };
      } else if (category === 'steel') {
        const qty = readQuantity(quantity);
        const result = calculateSteelMember({
          section: steelSection,
          lengthM: readLength(steelLength, 'طول'),
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${result.section} × ${formatNumber(qty)}`,
          detail: `طول ${formatNumber(result.lengthM, 2)} m · ${formatNumber(result.unitMassKgPerM, 3)} kg/m${
            isGalvanized ? ' گالوانیزه' : ' بدون پوشش'
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'steel',
        };
      } else if (category === 'fastener') {
        const qty = readQuantity(fastenerQuantity);
        const needsLength = fastenerKind === 'bolt' || fastenerKind === 'stud';
        const result = calculateFastener({
          type: fastenerKind,
          size: fastenerSize,
          lengthMm: needsLength ? fastenerLength : null,
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `${FASTENER_KIND_TEXT[fastenerKind]} ${result.size}${
            needsLength ? `×${fastenerLength}` : ''
          } × ${formatNumber(qty)}`,
          detail: `حجم ${formatNumber(result.volumeCm3, 2)} cm³${isGalvanized ? ' گالوانیزه' : ' بدون پوشش'}`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'fastener',
        };
      } else {
        const qty = readQuantity(washerQuantity);
        const side = readLength(washerSide, 'ضلع');
        const thickness = readLength(washerThickness, 'ضخامت');
        const hole = readLength(washerHole, 'قطر سوراخ');
        const result = calculateSquareWasher({
          sideMm: side,
          thicknessMm: thickness,
          holeDiameterMm: hole,
          quantity: qty,
          galvanize: isGalvanized,
        });
        entry = {
          id: `w-${++itemSeed}`,
          label: `واشر چهارگوش ${formatNumber(side)}×${formatNumber(thickness)} × ${formatNumber(qty)}`,
          detail: `سوراخ Ø${formatNumber(hole)} · حجم ${formatNumber(result.volumeCm3, 2)} cm³${
            isGalvanized ? ' گالوانیزه' : ' بدون پوشش'
          }`,
          massKg: result.massKg,
          volumeCm3: result.volumeCm3,
          group: 'fastener',
        };
      }

      setItems(list => [...list, entry]);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'محاسبه این قلم ناموفق بود.');
    }
  };

  const removeItem = (id: string) => {
    setItems(list => list.filter(item => item.id !== id));
  };

  const summary = summarizeWeights(items);

  const exportPdf = async () => {
    try {
      await printToolReport(
        buildWeightsReportPayload(items, {
          title: 'وزن و حجم متعلقات شبکه توزیع',
          subtitle: `${formatNumber(summary.count)} قلم · ${formatNumber(summary.totalMassKg, 3)} kg`,
        })
      );
    } catch (caught) {
      Alert.alert('خطا در ساخت گزارش', caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.');
    }
  };

  const handleCsv = () => {
    if (!items.length) return;

    setError('');
    void exportCsv('network-weights', (stamp) =>
      buildWeightsCsv(items, { title: 'گزارش وزن و حجم متعلقات شبکه توزیع', generatedAt: stamp })
    );
  };

  const galvanizeControl = (
    <View className="gap-1.5">
      <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">پوشش</Text>
      <SegmentedControl
        options={GALVANIZE_OPTIONS}
        selectedValue={galvanize}
        onChange={(value) => setGalvanize(value as 'yes' | 'no')}
      />
    </View>
  );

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">محاسبه وزن متعلقات شبکه</Text>

        <View className="h-10 w-10" />
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-4 pb-12" keyboardShouldPersistTaps="handled">
          <View className="rounded-2xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950">
            <Text className="text-right text-[11px] leading-6 text-blue-800 dark:text-blue-200">
              در این بخش وزن و حجم همهٔ متعلقات شبکهٔ توزیع — مقره، نبشی، ناودانی، تسمه، میلگرد، پیچ، مهره و
              واشر — ثبت شده است. قلم مورد نیاز را انتخاب کنید تا وزن و حجم همان قلم، و در ادامه جمع کل
              محاسبه شود. داده‌ها از فایل «وزن و حجم متعلقات شبکه توزیع» گرفته شده‌اند.
            </Text>
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">دستهٔ قلم</Text>
            <ChoiceChips
              options={CATEGORIES}
              value={category}
              onChange={(value) => setCategory(value as Category)}
            />
          </View>

          <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            {category === 'insulator' ? (
              <>
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">گروه مقره</Text>
                <ChoiceChips
                  dense
                  options={groups.map(group => ({ label: group, value: group }))}
                  value={insulatorGroup}
                  onChange={changeInsulatorGroup}
                />
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">مدل</Text>
                <ChoiceChips
                  dense
                  options={groupModels.map(item => ({ label: item.model, value: item.model }))}
                  value={model}
                  onChange={(value) => setModel(String(value))}
                />
                {selectedInsulator ? (
                  <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                    {selectedInsulator.ratedKV ? `ولتاژ نامی ${formatNumber(selectedInsulator.ratedKV, 1)} kV · ` : ''}
                    قطر {selectedInsulator.diameter ?? '—'} {selectedInsulator.dimensionUnit} · ارتفاع{' '}
                    {selectedInsulator.height ?? '—'} {selectedInsulator.dimensionUnit} · وزن{' '}
                    {selectedInsulator.weight} {selectedInsulator.weightUnit}
                  </Text>
                ) : null}
                <NumericField label="تعداد" value={quantity} onChangeText={setQuantity} placeholder="1" />
              </>
            ) : null}

            {category === 'angle' ? (
              <>
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">مقطع نبشی</Text>
                <ChoiceChips
                  dense
                  options={ANGLES.map(item => ({ label: item.section, value: item.section }))}
                  value={angleSection}
                  onChange={(value) => setAngleSection(String(value))}
                  />
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField label="طول هر شاخه (m)" value={angleLength} onChangeText={setAngleLength} placeholder="1" />
                  </View>
                  <View className="flex-1">
                    <NumericField label="تعداد" value={quantity} onChangeText={setQuantity} placeholder="1" />
                  </View>
                </View>
                {galvanizeControl}
              </>
            ) : null}

            {category === 'steel' ? (
              <>
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">مقطع</Text>
                <ChoiceChips
                  dense
                  options={STEEL_SECTIONS.map(item => ({ label: item.section, value: item.section }))}
                  value={steelSection}
                  onChange={(value) => setSteelSection(String(value))}
                />
                {selectedSteel ? (
                  <Text className="text-right text-[10px] text-gray-500 dark:text-gray-400">
                    وزن واحد طول: {formatNumber(selectedSteel.kgPerM, 3)} kg/m ({selectedSteel.description})
                  </Text>
                ) : null}
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField label="طول هر شاخه (m)" value={steelLength} onChangeText={setSteelLength} placeholder="1" />
                  </View>
                  <View className="flex-1">
                    <NumericField label="تعداد" value={quantity} onChangeText={setQuantity} placeholder="1" />
                  </View>
                </View>
                {galvanizeControl}
              </>
            ) : null}

            {category === 'fastener' ? (
              <>
                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">نوع</Text>
                <ChoiceChips dense options={FASTENER_KINDS} value={fastenerKind} onChange={changeFastenerKind} />

                <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">سایز</Text>
                <ChoiceChips
                  dense
                  options={sizes.map(size => ({ label: size, value: size }))}
                  value={fastenerSize}
                  onChange={(value) => changeFastenerSize(value as (typeof sizes)[number])}
                />

                {lengths.length ? (
                  <>
                    <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">طول پیچ (mm)</Text>
                    <ChoiceChips
                      dense
                      options={lengths.map(length => ({ label: String(length), value: length }))}
                      value={fastenerLength}
                      onChange={(value) => setFastenerLength(Number(value))}
                    />
                  </>
                ) : null}

                <NumericField label="تعداد" value={fastenerQuantity} onChangeText={setFastenerQuantity} placeholder="1" />
                {galvanizeControl}
                <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                  تعداد ردیف‌های «{FASTENER_KIND_TEXT[fastenerKind]}» در کاتالوگ:{' '}
                  {formatNumber(kindCatalogueCount)} ردیف · سایز {fastenerSize}:{' '}
                  {formatNumber(sizeCatalogueCount)} ردیف{lengths.length ? ' طول' : ''}
                </Text>
              </>
            ) : null}

            {category === 'washer' ? (
              <>
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField label="ضلع (mm)" value={washerSide} onChangeText={setWasherSide} placeholder="50" />
                  </View>
                  <View className="flex-1">
                    <NumericField label="ضخامت (mm)" value={washerThickness} onChangeText={setWasherThickness} placeholder="5" />
                  </View>
                </View>
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <NumericField label="قطر سوراخ (mm)" value={washerHole} onChangeText={setWasherHole} placeholder="12" />
                  </View>
                  <View className="flex-1">
                    <NumericField label="تعداد" value={washerQuantity} onChangeText={setWasherQuantity} placeholder="1" />
                  </View>
                </View>
                {galvanizeControl}
              </>
            ) : null}
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="افزودن قلم به فهرست"
            onPress={addItem}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3.5"
          >
            <Plus size={18} color="#FFFFFF" />
            <Text className="text-lg font-bold text-white">افزودن به فهرست</Text>
          </TouchableOpacity>

          {!!error ? (
            <Text className="text-right text-sm leading-6 text-red-600 dark:text-red-400">{error}</Text>
          ) : null}

          {!!notice ? (
            <Text className="text-right text-sm leading-6 text-blue-700 dark:text-blue-300">{notice}</Text>
          ) : null}

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">اقلام فهرست</Text>
            {items.length === 0 ? (
              <Text className="rounded-xl bg-white p-3 text-right text-[11px] text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                هنوز قلمی اضافه نشده است.
              </Text>
            ) : (
              items.map(item => (
                <View
                  key={item.id}
                  className="flex-row items-center gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
                >
                  <View className="flex-1">
                    <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">{item.label}</Text>
                    <Text className="mt-1 text-right text-[10px] text-gray-500 dark:text-gray-400">{item.detail}</Text>
                    <Text className="mt-1 text-right text-[11px] font-bold text-green-700 dark:text-green-400">
                      {formatNumber(item.massKg, 3)} kg
                      {item.volumeCm3 == null ? '' : ` · ${formatNumber(item.volumeCm3, 1)} cm³`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${item.label}`}
                    onPress={() => removeItem(item.id)}
                    className="h-8 w-8 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800"
                  >
                    <Trash2 size={14} color={isDark ? '#F87171' : '#DC2626'} />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <Text className="mb-1 text-right text-base font-bold text-gray-900 dark:text-white">جمع کل</Text>
            <SummaryRow label="تعداد اقلام" value={formatNumber(summary.count)} />
            <SummaryRow label="وزن کل" value={`${formatNumber(summary.totalMassKg, 3)} kg`} />
            <SummaryRow label="حجم کل" value={`${formatNumber(summary.totalVolumeCm3, 1)} cm³`} />
            <SummaryRow label="حجم کل (متر مکعب)" value={`${formatNumber(summary.totalVolumeM3, 6)} m³`} />
          </View>

          <View className="gap-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">تاریخچهٔ این ابزار</Text>
            {history.length === 0 ? (
              <Text className="rounded-xl bg-white p-3 text-right text-[11px] leading-6 text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                هنوز نسخه‌ای ذخیره نشده است. فهرست فعلی خودکار نگه داشته می‌شود تا با خروج از صفحه از دست نرود.
              </Text>
            ) : (
              history.map(entry => (
                <View
                  key={entry.calculationId}
                  className="gap-1 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
                >
                  <Text className="text-right text-[10px] text-gray-500 dark:text-gray-400">
                    {formatSavedAt(entry.createdAt)}
                  </Text>
                  <SummaryRow label="تعداد اقلام" value={`${formatNumber(entry.count)} قلم`} />
                  <SummaryRow label="وزن" value={`${formatNumber(entry.totalMassKg, 3)} kg`} />
                  <SummaryRow label="حجم" value={`${formatNumber(entry.totalVolumeCm3, 1)} cm³`} />
                  <TouchableOpacity
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`بازگردانی نسخهٔ ${formatSavedAt(entry.createdAt)}`}
                    disabled={historyBusy || entry.items.length === 0}
                    onPress={() => {
                      void restoreEntry(entry);
                    }}
                    className="mt-1 self-start rounded-lg bg-gray-100 px-3 py-1.5 dark:bg-gray-800"
                    style={{ opacity: historyBusy || entry.items.length === 0 ? 0.5 : 1 }}
                  >
                    <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
                      بازگردانی این نسخه
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">یادداشت‌های داده</Text>
            {WEIGHT_NOTES.map(note => (
              <Text key={note} className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                · {note}
              </Text>
            ))}
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="ذخیره فهرست در تاریخچه"
            onPress={() => {
              void saveToHistory();
            }}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3.5"
            style={{ opacity: items.length && !historyBusy ? 1 : 0.5 }}
            disabled={items.length === 0 || historyBusy}
          >
            <Save size={18} color="#FFFFFF" />
            <Text className="text-base font-bold text-white">ذخیره در تاریخچه</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="دریافت گزارش PDF وزن متعلقات"
            onPress={() => {
              void exportPdf();
            }}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5"
            style={{ opacity: items.length ? 1 : 0.5 }}
            disabled={items.length === 0}
          >
            <FileDown size={18} color="#FFFFFF" />
            <Text className="text-base font-bold text-white">پرینت / دریافت PDF فهرست</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="خروجی اکسل (CSV) فهرست"
            onPress={() => {
              handleCsv();
            }}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3.5"
            style={{ opacity: items.length && !csvBusy ? 1 : 0.5 }}
            disabled={items.length === 0 || csvBusy}
          >
            <Table size={18} color="#FFFFFF" />
            <Text className="text-base font-bold text-white">خروجی اکسل (CSV)</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
