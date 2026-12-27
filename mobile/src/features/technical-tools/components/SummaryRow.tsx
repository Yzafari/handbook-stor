import React from 'react';
import { Text, View } from 'react-native';

type SummaryRowProps = {
  label: string;
  value: string;
};

/**
 * One label/value result line. Labels are at least 14px and bold, values at
 * least 16px and extra bold; both are pure white in dark mode and black in
 * light mode so nothing fades into the background.
 */
export function SummaryRow({ label, value }: SummaryRowProps) {
  return (
    <View
      className="flex-row items-center justify-between gap-3 border-b border-gray-200 py-2.5 dark:border-gray-700"
      style={{ flexDirection: 'row' }}
    >
      <Text className="flex-1 text-right text-sm font-bold text-black dark:text-white" style={{ fontSize: 14 }}>
        {label}
      </Text>
      <Text
        className="text-base font-extrabold text-black dark:text-white"
        style={{ fontSize: 17, fontWeight: '800' }}
      >
        {value}
      </Text>
    </View>
  );
}

export default SummaryRow;
