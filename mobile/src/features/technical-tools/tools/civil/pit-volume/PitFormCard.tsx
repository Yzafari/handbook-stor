import React from 'react';
import { Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { NumericField } from '../../../components/NumericField';
import { SegmentedControl } from '../../../components/SegmentedControl';
import { ChoiceChips } from '../../../components/ChoiceChips';
import { StatusPill } from '../../../components/StatusPill';
import { SummaryRow } from '../../../components/SummaryRow';
import {
  PIT_POLE_LENGTHS,
  PIT_POLE_LENGTH_USES,
  PIT_POLE_STRENGTHS,
  type PitResult,
  type PitSettings,
} from '../../../services/pit-volume.service';
import { formatNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';
import { SHAPE_OPTIONS, type PitForm } from './pitForm';

type PitFormCardProps = {
  form: PitForm;
  index: number;
  total: number;
  selected: boolean;
  result?: PitResult;
  settings: PitSettings;
  onSelect: () => void;
  onChange: (patch: Partial<PitForm>) => void;
  onPoleChange: (poleLength: number, poleStrength: number) => void;
  onRemove: () => void;
};

export function PitFormCard({
  form,
  index,
  total,
  selected,
  result,
  settings,
  onSelect,
  onChange,
  onPoleChange,
  onRemove,
}: PitFormCardProps) {
  const { isDark } = useTheme();

  return (
    <View
      className={
        selected
          ? 'gap-3 rounded-2xl border-2 border-blue-500 bg-white p-3 dark:bg-gray-900'
          : 'gap-3 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900'
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`انتخاب چاله ${index + 1}`}
        onPress={onSelect}
        className="flex-row items-center justify-between"
      >
        <View className="flex-1">
          <Text className="text-right text-base font-bold text-gray-900 dark:text-white">
            چاله {index + 1} · {form.name || 'بدون نام'}
          </Text>
          <Text className="mt-1 text-right text-[10px] text-gray-500 dark:text-gray-400">
            {form.poleLength} m / {form.poleStrength} daN · تعداد {form.count}
          </Text>
        </View>

        {result ? (
          <StatusPill
            tone={result.standard ? 'good' : 'bad'}
            label={result.standard ? 'استاندارد' : 'غیراستاندارد'}
          />
        ) : null}
      </Pressable>

      <View className="flex-row items-end gap-3">
        <View className="flex-1 gap-1">
          <Text className="text-[11px] text-gray-500 dark:text-gray-400">نام / نوع</Text>
          <TextInput
            value={form.name}
            onChangeText={(value) => onChange({ name: value })}
            placeholder="مثلاً پایه فشار متوسط"
            placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-right text-sm text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
          />
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`حذف چاله ${index + 1}`}
          disabled={total < 2}
          onPress={onRemove}
          className="h-9 w-9 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800"
          style={{ opacity: total < 2 ? 0.4 : 1 }}
        >
          <Trash2 size={16} color={isDark ? '#F87171' : '#DC2626'} />
        </TouchableOpacity>
      </View>

      <View className="gap-1.5">
        <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
          طول پایه (m)
        </Text>
        <ChoiceChips
          dense
          options={PIT_POLE_LENGTHS.map((length) => ({ label: String(length), value: length }))}
          value={form.poleLength}
          onChange={(value) => onPoleChange(value, form.poleStrength)}
        />
      </View>

      <View className="gap-1.5">
        <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
          قدرت کشش پایه (daN)
        </Text>
        <ChoiceChips
          dense
          options={PIT_POLE_STRENGTHS.map((strength) => ({
            label: String(strength),
            value: strength,
          }))}
          value={form.poleStrength}
          onChange={(value) => onPoleChange(form.poleLength, value)}
        />
      </View>

      <Text className="text-right text-[10px] text-gray-500 dark:text-gray-400">
        کاربرد متداول: {PIT_POLE_LENGTH_USES[form.poleLength] ?? '—'}
      </Text>

      <View className="gap-1.5">
        <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">شکل چاله</Text>
        <SegmentedControl
          options={SHAPE_OPTIONS}
          selectedValue={form.shape}
          onChange={(value) => onChange({ shape: value as PitForm['shape'] })}
        />
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumericField
            label="عمق نشست پایه (m)"
            value={form.embedDepth}
            onChangeText={(value) => onChange({ embedDepth: value })}
            placeholder="1.8"
          />
        </View>
        <View className="flex-1">
          <NumericField
            label="بستر زیر پایه (m)"
            value={form.bedDepth}
            onChangeText={(value) => onChange({ bedDepth: value })}
            placeholder="0.1"
          />
        </View>
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumericField
            label={form.shape === 'circ' ? 'قطر (m)' : 'عرض (m)'}
            value={form.width}
            onChangeText={(value) => onChange({ width: value })}
            placeholder="1"
          />
        </View>
        {form.shape === 'rect' ? (
          <View className="flex-1">
            <NumericField
              label="طول (m)"
              value={form.length}
              onChangeText={(value) => onChange({ length: value })}
              placeholder="1"
            />
          </View>
        ) : (
          <View className="flex-1" />
        )}
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumericField
            label="تعداد چاله"
            value={form.count}
            onChangeText={(value) => onChange({ count: value })}
            placeholder="1"
          />
        </View>
        <View className="flex-1">
          <NumericField
            label="ارتفاع سنگ لاشه (٪ عمق)"
            value={form.stoneRatio}
            onChangeText={(value) => onChange({ stoneRatio: value })}
            placeholder="60"
          />
        </View>
      </View>

      <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
        اندازه‌گیری قطر پایه در دو ارتفاع (از انتهای پایین پایه)
      </Text>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumericField
            label="قطر اول d1 (m)"
            value={form.diameter1}
            onChangeText={(value) => onChange({ diameter1: value })}
            placeholder="0.295"
          />
        </View>
        <View className="flex-1">
          <NumericField
            label="در ارتفاع h1 (m)"
            value={form.height1}
            onChangeText={(value) => onChange({ height1: value })}
            placeholder="0"
          />
        </View>
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1">
          <NumericField
            label="قطر دوم d2 (m)"
            value={form.diameter2}
            onChangeText={(value) => onChange({ diameter2: value })}
            placeholder="0.16"
          />
        </View>
        <View className="flex-1">
          <NumericField
            label="در ارتفاع h2 (m)"
            value={form.height2}
            onChangeText={(value) => onChange({ height2: value })}
            placeholder="9"
          />
        </View>
      </View>

      {result ? (
        <View className="gap-1 rounded-xl bg-gray-50 p-3 dark:bg-gray-950">
          <SummaryRow
            label="عمق چاله / سطح"
            value={`${formatNumber(result.depth, 2)} m / ${formatNumber(result.area, 2)} m²`}
          />
          <SummaryRow
            label="قطر پایه در کف (x) / تراز زمین (y)"
            value={`${formatNumber(result.bottomDiameter, 3)} / ${formatNumber(result.groundDiameter, 3)} m`}
          />
          <SummaryRow
            label="شیب قطر tan α / زاویه"
            value={`${formatNumber(result.tan, 5)} / ${formatNumber(result.angle, 3)}°`}
          />
          <SummaryRow label="کندن چاله" value={`${formatNumber(result.excavation, 3)} m³`} />
          <SummaryRow
            label="پایه داخل چاله (سنگ / ملات)"
            value={`${formatNumber(result.poleVolume, 3)} (${formatNumber(result.poleInStone, 3)} / ${formatNumber(result.poleInMortar, 3)})`}
          />
          <SummaryRow
            label="سنگ لاشه / ملات"
            value={`${formatNumber(result.stoneVolume, 3)} / ${formatNumber(result.mortarVolume, 3)} m³`}
          />
          <SummaryRow
            label="اختلاف با پایه استوانه‌ای (سنگ + ملات)"
            value={`+${formatNumber(result.stoneTaperExtra, 3)} / +${formatNumber(result.mortarTaperExtra, 3)} m³`}
          />
          <SummaryRow label="فاصله پایه تا دیواره" value={`${formatNumber(result.gap, 2)} m`} />

          <View className="mt-1 flex-row flex-wrap gap-2">
            <StatusPill
              tone={result.fits ? 'good' : 'bad'}
              label={result.fits ? 'ابعاد مناسب' : 'ابعاد نامناسب'}
            />
            <StatusPill
              tone={result.standard ? 'good' : 'bad'}
              label={result.standard ? 'محاسبات استاندارد' : 'محاسبات غیر استاندارد'}
            />
          </View>

          {!result.standard ? (
            <Text className="mt-1 text-right text-[10px] leading-6 text-red-600 dark:text-red-400">
              {!result.stoneStandard
                ? `ارتفاع سنگ لاشه ${formatNumber(result.stoneHeight, 2)} m کمتر از حداقل ${formatNumber(settings.minStoneRatio * result.depth, 2)} m است. `
                : ''}
              {!result.mortarStandard
                ? `ارتفاع ملات ${formatNumber(result.mortarHeight, 2)} m کمتر از حداقل ${formatNumber(settings.minMortarHeight, 2)} m است.`
                : ''}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}