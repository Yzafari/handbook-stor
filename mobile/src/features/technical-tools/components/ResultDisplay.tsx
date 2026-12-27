import React from 'react';
import { Text, View } from 'react-native';
import { AlertTriangle, CheckCircle } from 'lucide-react-native';
import type { VoltageDropResult } from '../services/calculator.service';
import { useTheme } from '../../../core/theme/ThemeContext';
import { HeroResultCard } from './HeroResultCard';

type ResultDisplayProps = {
  result: VoltageDropResult;
};

export function ResultDisplay({ result }: ResultDisplayProps) {
  const { isDark } = useTheme();

  const isAllowed = result.status === 'مجاز';
  const Icon = isAllowed ? CheckCircle : AlertTriangle;

  const iconColor = isAllowed
    ? isDark
      ? '#4ADE80'
      : '#16A34A'
    : isDark
      ? '#F87171'
      : '#DC2626';

  const containerClass = isAllowed
    ? 'rounded-2xl border-2 border-green-600 bg-green-50 p-4 dark:border-green-400 dark:bg-green-950/40'
    : 'rounded-2xl border-2 border-red-600 bg-red-50 p-4 dark:border-red-400 dark:bg-red-950/40';

  const titleClass = isAllowed
    ? 'text-base font-extrabold text-black dark:text-white'
    : 'text-base font-extrabold text-black dark:text-white';

  const labelClass = 'text-sm font-bold text-black dark:text-white';
  const valueClass = 'text-2xl font-black text-black dark:text-white';

  return (
    <View className="gap-3">
      <HeroResultCard
        label="درصد افت ولتاژ"
        value={`${result.percent}`}
        unit="%"
        tone={isAllowed ? 'green' : 'blue'}
        subvalues={[
          { label: 'افت ولتاژ', value: `${result.deltaV} V` },
          { label: 'حداکثر افت مجاز', value: `${result.maxAllowedPercent}%` },
        ]}
      />

      <View className={containerClass}>
        <View className="flex-row items-center justify-between" style={{ flexDirection: 'row' }}>
          <View className="flex-row items-center gap-2" style={{ flexDirection: 'row' }}>
            <Icon size={20} color={iconColor} />
            <Text className={titleClass}>وضعیت: {result.status}</Text>
          </View>

          <View
            className={
              isAllowed
                ? 'rounded-full bg-green-700 px-2.5 py-1'
                : 'rounded-full bg-red-700 px-2.5 py-1'
            }
          >
            <Text className="text-xs font-extrabold text-white">
              {isAllowed ? 'حد مجاز رعایت شده' : 'بیش از حد مجاز'}
            </Text>
          </View>
        </View>

        <View className="mt-3 gap-2" style={{ flexDirection: 'row' }}>
          <View className="flex-1 rounded-xl bg-white px-3 py-2.5 dark:bg-gray-900">
            <Text className={labelClass}>افت ولتاژ</Text>
            <Text className={`mt-1 ${valueClass}`}>{result.deltaV} V</Text>
          </View>

          <View className="flex-1 rounded-xl bg-white px-3 py-2.5 dark:bg-gray-900">
            <Text className={labelClass}>مقاومت هادی</Text>
            <Text className={`mt-1 ${valueClass}`}>{result.resistancePerKm} Ω/km</Text>
          </View>
        </View>

        <Text className="mt-3 text-right text-sm font-semibold leading-6 text-black dark:text-white">
          این محاسبه صرفا جنبه راهنما دارد و فرمول‌های نهایی در حال تأیید هستند.
        </Text>
      </View>
    </View>
  );
}

export default ResultDisplay;
