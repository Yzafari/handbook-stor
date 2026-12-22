import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Search } from 'lucide-react-native';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { SummaryRow } from '../../../components/SummaryRow';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { useToolPdf } from '../../../hooks/useToolPdf';
import {
  OFFICIAL_CODE_NOTE,
  POLE_CODE_DISCLAIMER,
  POLE_CODE_LENGTHS,
  POLE_CODE_NOTES,
  buildPoleCodeTable,
  filterPoleCodes,
} from '../../../services/pole-codes.service';
import { formatNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';

type LengthFilter = 'all' | number;

export default function PoleCodesScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('civil.pole-codes');

  const [query, setQuery] = useState('');
  const [lengthFilter, setLengthFilter] = useState<LengthFilter>('all');

  const table = useMemo(() => buildPoleCodeTable(), []);
  const records = useMemo(
    () =>
      filterPoleCodes(table, {
        query,
        lengthM: lengthFilter === 'all' ? undefined : lengthFilter,
      }),
    [table, query, lengthFilter]
  );

  const lengthOptions: { label: string; value: LengthFilter }[] = [
    { label: 'همه', value: 'all' },
    ...POLE_CODE_LENGTHS.map((length) => ({
      label: `${formatNumber(length, 0)} m`,
      value: length as LengthFilter,
    })),
  ];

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">کدهای پایه بتنی</Text>

        <ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf({
              title: 'کدهای پایه بتنی',
              sections: [],
              tables: [
                {
                  title: 'کدهای محاسباتی',
                  columns: ['کد محاسباتی', 'طول (m)', 'مقاومت نوک (daN)', 'قطر نوک (mm)', 'قطر کف (mm)', 'عمق نصب (m)', 'ارتفاع آزاد (m)', 'شیب (mm/m)'],
                  rows: records.map((record) => [
                    `${formatNumber(record.lengthM, 0)}/${formatNumber(record.strengthDaN, 0)}`,
                    formatNumber(record.lengthM, 0),
                    formatNumber(record.strengthDaN, 0),
                    formatNumber(record.tipDiameterMm, 0),
                    formatNumber(record.buttDiameterMm, 0),
                    formatNumber(record.embedmentM, 2),
                    formatNumber(record.freeHeightM, 2),
                    formatNumber(record.conicityMmPerM, 0),
                  ]),
                },
              ],
              notes: [POLE_CODE_DISCLAIMER, ...POLE_CODE_NOTES],
            })
          }
        />
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-4 py-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <View className="gap-1 rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950">
          <Text className="text-right text-sm font-bold text-amber-900 dark:text-amber-200">
            این کد محاسباتی است، نه کد رسمی
          </Text>
          <Text className="text-right text-[11px] leading-6 text-amber-800 dark:text-amber-200">
            {POLE_CODE_DISCLAIMER}
          </Text>
        </View>

        <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
          <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">
            تفکیک دو کد
          </Text>
          <SummaryRow label="کد محاسباتی (این ابزار)" value="طول/مقاومت نوک، مثلاً ۱۲/۴۰۰" />
          <SummaryRow label="کد رسمی کارخانه / شرکت توزیع" value="ثبت نشده در این ابزار" />
          <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
            {OFFICIAL_CODE_NOTE}
          </Text>
        </View>

        <Text className="text-right text-sm leading-6 text-gray-500 dark:text-gray-400">
          کد محاسباتی از «طول/مقاومت نوک» ساخته می‌شود؛ مثلاً 12/400 یعنی پایهٔ ۱۲ متری با مقاومت
          ۴۰۰ دسی‌نیوتن. قطر نوک و کف از مدل مخروطی ۱۵ میلی‌متر بر متر و عمق نصب ۱۰٪ طول به‌علاوهٔ
          ۰٫۶ متر محاسبه می‌شود.
        </Text>

        <View className="flex-row items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 dark:border-gray-800 dark:bg-gray-900">
          <Search size={16} color={isDark ? '#9CA3AF' : '#6B7280'} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="جست‌وجوی کد، طول یا مقاومت؛ مثلاً 12/400 یا 400"
            placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
            className="flex-1 py-3 text-right text-base text-gray-900 dark:text-white"
          />
        </View>

        <View className="gap-2">
          <Text className="text-base font-bold text-gray-900 dark:text-white">طول پایه</Text>
          <ChoiceChips
            dense
            options={lengthOptions}
            value={lengthFilter}
            onChange={(value) => setLengthFilter(value)}
          />
        </View>

        <Text className="text-right text-[11px] text-gray-500 dark:text-gray-400">
          {formatNumber(table.length, 0)} کد در جدول · {formatNumber(records.length, 0)} کد نمایش
          داده می‌شود
        </Text>

        {records.length === 0 ? (
          <Text className="rounded-xl bg-white p-3 text-right text-[11px] leading-6 text-gray-500 dark:bg-gray-900 dark:text-gray-400">
            کدی با این جست‌وجو پیدا نشد. طول یا مقاومت را جدا وارد کنید (مثلاً 400).
          </Text>
        ) : (
          records.map((record) => (
            <View
              key={record.calculationCode}
              className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900"
            >
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Text className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    کد محاسباتی
                  </Text>
                  <Text className="text-lg font-bold text-gray-900 dark:text-white">
                    {formatNumber(record.lengthM, 0)}/{formatNumber(record.strengthDaN, 0)}
                  </Text>
                </View>
                <Text className="text-[10px] text-gray-500 dark:text-gray-400">
                  طول {formatNumber(record.lengthM, 0)} m · مقاومت نوک{' '}
                  {formatNumber(record.strengthDaN, 0)} daN
                </Text>
              </View>

              <SummaryRow label="کد رسمی کارخانه" value="ثبت نشده — از پلاک پایه یا کاتالوگ" />

              <SummaryRow
                label="قطر نوک / کف"
                value={`${formatNumber(record.tipDiameterMm, 0)} / ${formatNumber(
                  record.buttDiameterMm,
                  0
                )} mm`}
              />
              <SummaryRow
                label="عمق نصب / ارتفاع آزاد"
                value={`${formatNumber(record.embedmentM, 2)} / ${formatNumber(
                  record.freeHeightM,
                  2
                )} m`}
              />
              <SummaryRow label="شیب" value={`${formatNumber(record.conicityMmPerM, 0)} mm/m`} />
              <Text className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400">
                کاربرد رایج: {record.usage}
              </Text>
            </View>
          ))
        )}

        <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
          <Text className="text-right text-sm font-bold text-gray-900 dark:text-white">
            یادداشت‌های داده
          </Text>
          {POLE_CODE_NOTES.map((note) => (
            <Text
              key={note}
              className="text-right text-[10px] leading-6 text-gray-500 dark:text-gray-400"
            >
              · {note}
            </Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
