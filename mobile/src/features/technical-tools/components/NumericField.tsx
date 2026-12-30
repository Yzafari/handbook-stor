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

/**
 * One labelled numeric field, matching the shared tool input style:
 * pure white bold text in dark mode, pure black bold text in light mode,
 * dark input background #0f172a with border #334155 in dark mode.
 */
export function NumericField({ label, value, onChangeText, placeholder, hint }: NumericFieldProps) {
  const { isDark } = useTheme();
  const textColor = isDark ? '#FFFFFF' : '#000000';

  return (
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between">
        <Text style={{ color: textColor, fontWeight: '700', fontSize: 14 }}>{label}</Text>
        {hint ? (
          <Text style={{ color: textColor, fontWeight: '700', fontSize: 12 }}>{hint}</Text>
        ) : null}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="numeric"
        placeholder={placeholder}
        placeholderTextColor={isDark ? '#94A3B8' : '#64748B'}
        style={{
          borderRadius: 12,
          borderWidth: 1,
          borderColor: isDark ? '#334155' : '#CBD5E1',
          backgroundColor: isDark ? '#0f172a' : '#FFFFFF',
          color: textColor,
          fontWeight: '700',
          fontSize: 16,
          paddingHorizontal: 14,
          paddingVertical: 12,
          textAlign: 'right',
        }}
      />
    </View>
  );
}

export default NumericField;
