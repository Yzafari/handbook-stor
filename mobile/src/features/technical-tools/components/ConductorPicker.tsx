import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Pencil, Search, X } from 'lucide-react-native';
import {
  CONDUCTOR_CATEGORIES,
  CONDUCTOR_CATEGORY_LABELS,
  createManualConductor,
  searchConductors,
  type ConductorCategory,
  type ConductorSpec,
} from '../services/conductorCatalog';
import { formatNumber, parseNumber } from '../utils/numberInput';
import { useTheme } from '../../../core/theme/ThemeContext';

type ConductorPickerProps = {
  value: ConductorSpec;
  onChange: (conductor: ConductorSpec) => void;
  /** Limit the list to LV or MV tool contexts. */
  network?: 'LV' | 'MV';
  /** Hide non-mechanical cables (underground etc.). Default true. */
  calculableOnly?: boolean;
  allowManual?: boolean;
  label?: string;
};

const MANUAL_FIELDS: { key: keyof ManualForm; label: string; hint?: string }[] = [
  { key: 'area', label: 'سطح مقطع (mm²)' },
  { key: 'diameter', label: 'قطر بیرونی (mm)' },
  { key: 'weight', label: 'وزن واحد (daN/m)' },
  { key: 'uts', label: 'بار گسیختگی UTS (daN)' },
  { key: 'elastic', label: 'مدول الاستیسیته E (daN/mm²)' },
  { key: 'alpha', label: 'ضریب انبساط alpha (1/°C)', hint: 'مثلاً 0.0000191' },
  { key: 'r20', label: 'مقاومت R20 (Ω/km) — اختیاری' },
  { key: 'x', label: 'راکتانس X (Ω/km) — اختیاری' },
];

type ManualForm = {
  name: string;
  area: string;
  diameter: string;
  weight: string;
  uts: string;
  elastic: string;
  alpha: string;
  r20: string;
  x: string;
};

const EMPTY_MANUAL: ManualForm = {
  name: '',
  area: '',
  diameter: '',
  weight: '',
  uts: '',
  elastic: '8000',
  alpha: '0.0000191',
  r20: '',
  x: '',
};

export function ConductorPicker({
  value,
  onChange,
  network,
  calculableOnly = true,
  allowManual = true,
  label = 'هادی / کابل',
}: ConductorPickerProps) {
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ConductorCategory | 'all'>('all');
  const [manualMode, setManualMode] = useState(false);
  const [manual, setManual] = useState<ManualForm>(EMPTY_MANUAL);
  const [manualError, setManualError] = useState('');

  const results = useMemo(
    () =>
      searchConductors({
        query,
        category,
        network,
        calculableOnly,
      }),
    [query, category, network, calculableOnly]
  );

  const select = (conductor: ConductorSpec) => {
    onChange(conductor);
    setOpen(false);
    setManualMode(false);
    setManualError('');
  };

  const submitManual = () => {
    try {
      const manualConductor = createManualConductor({
        name: manual.name,
        area: parseNumber(manual.area) ?? NaN,
        diameter: parseNumber(manual.diameter) ?? NaN,
        weightDaNPerM: parseNumber(manual.weight) ?? NaN,
        utsDaN: parseNumber(manual.uts) ?? NaN,
        elasticModulus: parseNumber(manual.elastic) ?? NaN,
        alpha: parseNumber(manual.alpha) ?? NaN,
        r20: parseNumber(manual.r20) ?? undefined,
        x: parseNumber(manual.x) ?? undefined,
      });
      select(manualConductor);
    } catch (error) {
      setManualError(error instanceof Error ? error.message : 'مشخصات دستی معتبر نیست.');
    }
  };

  const specLine = `مقطع ${formatNumber(value.area, 1)} mm² · قطر ${formatNumber(
    value.diameter,
    2
  )} mm · وزن ${formatNumber(value.weight, 3)} daN/m · UTS ${formatNumber(value.uts, 0)} daN`;

  return (
    <View className="gap-2">
      <Text className="text-right text-base font-bold text-black dark:text-white">{label}</Text>

      <View className="rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
        <View className="flex-row items-start justify-between gap-2" style={{ flexDirection: 'row' }}>
          <View className="flex-1">
            <Text className="text-right text-base font-extrabold text-black dark:text-white">
              {value.name}
            </Text>
            <Text className="mt-1 text-right text-sm font-semibold text-black dark:text-white">
              {specLine}
            </Text>
            <Text className="mt-1 text-right text-sm font-semibold leading-6 text-black dark:text-white">
              مبناى UTS: {value.utsNote || 'کاتالوگ'} (منبع: {value.source})
            </Text>
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="تغییر هادی یا کابل"
          onPress={() => {
            setOpen(true);
            setManualMode(false);
            setManualError('');
          }}
          className="mt-3 flex-row items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 py-3"
          style={{ flexDirection: 'row' }}
        >
          <Search size={18} color="#FFFFFF" />
          <Text className="text-base font-extrabold text-white">
            انتخاب از لیست کامل هادی‌ها و کابل‌ها / ورود دستی
          </Text>
        </TouchableOpacity>
      </View>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-gray-50 dark:bg-gray-950">
          <View
            className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900"
            style={{ flexDirection: 'row' }}
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="بستن انتخابگر هادی"
              onPress={() => setOpen(false)}
              className="h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
            >
              <X size={20} color={isDark ? '#FFFFFF' : '#000000'} />
            </TouchableOpacity>
            <Text className="flex-1 text-center text-lg font-extrabold text-black dark:text-white">
              انتخاب هادی / کابل
            </Text>
            <View className="w-10" />
          </View>

          <View className="flex-row gap-2 px-4 py-3" style={{ flexDirection: 'row' }}>
            <TouchableOpacity
              onPress={() => setManualMode(false)}
              className={`flex-1 items-center rounded-xl border px-3 py-2.5 ${
                !manualMode
                  ? 'border-blue-600 bg-blue-600'
                  : 'border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900'
              }`}
            >
              <Text
                className={`text-sm font-extrabold ${
                  !manualMode ? 'text-white' : 'text-black dark:text-white'
                }`}
              >
                لیست کاتالوگ
              </Text>
            </TouchableOpacity>
            {allowManual ? (
              <TouchableOpacity
                onPress={() => setManualMode(true)}
                className={`flex-1 items-center rounded-xl border px-3 py-2.5 ${
                  manualMode
                    ? 'border-blue-600 bg-blue-600'
                    : 'border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900'
                }`}
              >
                <Text
                  className={`text-sm font-extrabold ${
                    manualMode ? 'text-white' : 'text-black dark:text-white'
                  }`}
                >
                  ورود دستی مشخصات
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {manualMode ? (
            <ScrollView
              className="flex-1"
              contentContainerClassName="gap-3 px-4 py-3 pb-32"
              keyboardShouldPersistTaps="handled"
            >
              <View className="gap-2">
                <Text className="text-right text-sm font-bold text-black dark:text-white" style={{ fontWeight: '700' }}>
                  نام هادی / کابل (اختیاری)
                </Text>
                <TextInput
                  value={manual.name}
                  onChangeText={(text) => setManual((prev) => ({ ...prev, name: text }))}
                  placeholder="مثلاً هادی خاص پروژه"
                  placeholderTextColor={isDark ? '#94A3B8' : '#64748B'}
                  className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-right text-base font-bold text-black dark:border-[#334155] dark:bg-[#0f172a] dark:text-white"
                />
              </View>

              {MANUAL_FIELDS.map((field) => (
                <View key={field.key} className="gap-2">
                  <Text className="text-right text-sm font-bold text-black dark:text-white" style={{ fontWeight: '700' }}>
                    {field.label}
                  </Text>
                  <TextInput
                    value={manual[field.key]}
                    onChangeText={(text) =>
                      setManual((prev) => ({ ...prev, [field.key]: text }))
                    }
                    keyboardType={field.key === 'name' ? 'default' : 'numeric'}
                    placeholder={field.hint ?? ''}
                    placeholderTextColor={isDark ? '#9CA3AF' : '#6B7280'}
                    className="rounded-xl border border-gray-300 bg-white px-4 py-3 text-right text-base text-black dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                  />
                </View>
              ))}

              {manualError ? (
                <Text className="text-right text-sm font-bold text-red-700 dark:text-red-300">
                  {manualError}
                </Text>
              ) : null}

              <TouchableOpacity
                onPress={submitManual}
                className="mt-2 flex-row items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5"
                style={{ flexDirection: 'row' }}
              >
                <Pencil size={18} color="#FFFFFF" />
                <Text className="text-base font-extrabold text-white">
                  استفاده از مشخصات دستی
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            <>
              <View
                className="mx-4 flex-row items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 dark:border-gray-700 dark:bg-gray-900"
                style={{ flexDirection: 'row' }}
              >
                <Search size={18} color={isDark ? '#FFFFFF' : '#000000'} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="جستجو بر نام فارسی/انگلیسی یا کد هادی..."
                  placeholderTextColor={isDark ? '#94A3B8' : '#64748B'}
                  className="flex-1 py-3 text-right text-base font-bold text-black dark:bg-[#0f172a] dark:text-white"
                />
              </View>

              <View className="py-2">
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
                >
                  {CONDUCTOR_CATEGORIES.map((item) => {
                    const active = category === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        onPress={() => setCategory(item.key)}
                        className={`rounded-full border px-3 py-2 ${
                          active
                            ? 'border-blue-600 bg-blue-600'
                            : 'border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900'
                        }`}
                      >
                        <Text
                          className={`text-sm font-bold ${
                            active ? 'text-white' : 'text-black dark:text-white'
                          }`}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              <ScrollView
                className="flex-1"
                contentContainerClassName="gap-2 px-4 pb-32"
                keyboardShouldPersistTaps="handled"
              >
                {results.length === 0 ? (
                  <Text className="py-8 text-center text-base font-bold text-black dark:text-white">
                    موردی با این جستجو پیدا نشد.
                  </Text>
                ) : (
                  results.map((item) => {
                    const selected = item.id === value.id;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        accessibilityLabel={item.name}
                        onPress={() => select(item)}
                        className={`rounded-2xl border p-3 ${
                          selected
                            ? 'border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/50'
                            : 'border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900'
                        }`}
                      >
                        <View
                          className="flex-row items-center justify-between gap-2"
                          style={{ flexDirection: 'row' }}
                        >
                          <Text className="flex-1 text-right text-base font-extrabold text-black dark:text-white">
                            {item.name}
                          </Text>
                          {selected ? <Check size={20} color="#16A34A" /> : null}
                        </View>
                        <Text className="mt-1 text-right text-sm font-semibold text-black dark:text-white">
                          {item.nameEn} · {CONDUCTOR_CATEGORY_LABELS[item.category]}
                        </Text>
                        <Text className="mt-1 text-right text-sm font-semibold leading-6 text-black dark:text-white">
                          مقطع {formatNumber(item.area, 1)} mm² · وزن {formatNumber(item.weight, 3)} daN/m · UTS{' '}
                          {formatNumber(item.uts, 0)} daN ({item.utsBasis === 'messenger' ? 'سیم نگهدارنده' : item.utsBasis === 'bundle' ? 'کل باندل' : 'هادی'})
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

export default ConductorPicker;
