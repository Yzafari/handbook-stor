import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTheme } from '../../../core/theme/ThemeContext';

type NumericFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  hint?: string;
};

/** One labelled numeric field, matching the styling of the tool screens. */
export function NumericField({ label, value, onChangeText, placeholder, hint }: NumericFieldProps) {
  const { isDark } = useTheme();

  return (
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-base font-bold text-gray-900 dark:text-white">{label}</Text>
        {hint ? <Text className="text-[10px] text-gray-500 dark:text-gray-400">{hint}</Text> : null}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="numeric"
        placeholder={placeholder}
        placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
        className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
      />
    </View>
  );
}

export default NumericField;
