import React from 'react';
import { Text, View } from 'react-native';
import { Star } from 'lucide-react-native';

type HeroSubValue = {
  label: string;
  value: string;
};

type HeroResultCardProps = {
  /** Small title above the result, default «نتیجه اصلی». */
  title?: string;
  /** Name of the main output. */
  label: string;
  /** Main numeric value (already formatted, without unit). */
  value: string;
  unit?: string;
  note?: string;
  subvalues?: HeroSubValue[];
  tone?: 'green' | 'blue';
};

/**
 * The one answer a tool exists for. It sits at the top of the results with a
 * large, fully bold value in white (dark) or black (light).
 */
export function HeroResultCard({
  title = 'نتیجه اصلی',
  label,
  value,
  unit,
  note,
  subvalues = [],
  tone = 'green',
}: HeroResultCardProps) {
  const container =
    tone === 'blue'
      ? 'rounded-3xl border-2 border-blue-500 bg-blue-50 p-4 dark:border-blue-400 dark:bg-blue-950/50'
      : 'rounded-3xl border-2 border-emerald-500 bg-emerald-50 p-4 dark:border-emerald-400 dark:bg-emerald-950/50';
  const titleColor = tone === 'blue' ? 'text-blue-800 dark:text-blue-200' : 'text-emerald-800 dark:text-emerald-200';
  const iconColor = tone === 'blue' ? '#1D4ED8' : '#047857';

  return (
    <View className={container}>
      <View className="flex-row items-center gap-2">
        <Star size={18} color={iconColor} fill={iconColor} />
        <Text className={`text-sm font-extrabold ${titleColor}`}>{title}</Text>
      </View>

      <Text className="mt-2 text-right text-base font-bold text-black dark:text-white">{label}</Text>

      <View className="mt-1 flex-row flex-wrap items-baseline gap-2" style={{ flexDirection: 'row' }}>
        <Text
          className="text-[30px] font-black leading-tight text-black dark:text-white"
          style={{ fontSize: 30, fontWeight: '900' }}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {value}
        </Text>
        {unit ? (
          <Text className="text-lg font-extrabold text-black dark:text-white">{unit}</Text>
        ) : null}
      </View>

      {subvalues.map((item) => (
        <View
          key={item.label}
          className="mt-2 flex-row items-center justify-between gap-3 rounded-2xl bg-white px-3 py-2.5 dark:bg-gray-900"
        >
          <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white">
            {item.label}
          </Text>
          <Text className="text-base font-extrabold text-black dark:text-white">{item.value}</Text>
        </View>
      ))}

      {note ? (
        <Text className="mt-2 text-right text-sm font-semibold leading-6 text-black dark:text-white">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

export default HeroResultCard;
