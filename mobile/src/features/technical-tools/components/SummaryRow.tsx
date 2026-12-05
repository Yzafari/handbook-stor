import React from 'react';
import { Text, View } from 'react-native';

type SummaryRowProps = {
  label: string;
  value: string;
};

export function SummaryRow({ label, value }: SummaryRowProps) {
  return (
    <View className="flex-row items-center justify-between border-b border-gray-100 py-1.5 dark:border-gray-800">
      <Text className="text-[11px] text-gray-600 dark:text-gray-300">{label}</Text>
      <Text className="text-xs font-bold text-gray-900 dark:text-white">{value}</Text>
    </View>
  );
}