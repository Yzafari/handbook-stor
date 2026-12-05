import React from 'react';
import { Pressable, Text, View } from 'react-native';

export type Choice<T extends string | number> = { label: string; value: T };

type ChoiceChipsProps<T extends string | number> = {
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Compact chips for dense forms. */
  dense?: boolean;
};

/** One-of-many selector rendered as wrapping chips. */
export function ChoiceChips<T extends string | number>({
  options,
  value,
  onChange,
  dense = false,
}: ChoiceChipsProps<T>) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            className={
              isSelected
                ? `rounded-xl bg-green-600 ${dense ? 'px-2.5 py-1.5' : 'px-3 py-2'}`
                : `rounded-xl bg-gray-100 dark:bg-gray-800 ${dense ? 'px-2.5 py-1.5' : 'px-3 py-2'}`
            }
          >
            <Text
              className={
                isSelected
                  ? `font-bold text-white ${dense ? 'text-[11px]' : 'text-xs'}`
                  : `font-semibold text-gray-700 dark:text-gray-300 ${dense ? 'text-[11px]' : 'text-xs'}`
              }
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}