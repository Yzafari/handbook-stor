import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ArrowRight, BookOpen } from 'lucide-react-native';
import { useTheme } from '../../../core/theme/ThemeContext';

type ToolHeaderProps = {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
};

/**
 * Official page header: the software name on top, the tool title under it.
 * It is rendered outside the scroll view, so it stays fixed while scrolling.
 */
export function ToolHeader({ title, onBack, right }: ToolHeaderProps) {
  const { isDark } = useTheme();

  return (
    <View className="border-b-2 border-blue-600 bg-white dark:border-blue-400 dark:bg-gray-900">
      <View
        className="flex-row items-center gap-2 px-4 pb-2 pt-2"
        style={{ flexDirection: 'row' }}
      >
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-blue-600 dark:bg-blue-500">
          <BookOpen size={20} color="#FFFFFF" />
        </View>
        <Text
          className="text-[22px] font-black text-black dark:text-white"
          style={{ fontSize: 22, fontWeight: '900' }}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          نرم افزار هندبوک توزیع
        </Text>
      </View>
      <View
        className="flex-row items-center justify-between border-t border-gray-200 px-3 py-2 dark:border-gray-700"
        style={{ flexDirection: 'row' }}
      >
        {onBack ? (
          <TouchableOpacity
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="بازگشت"
            onPress={onBack}
            className="h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
          >
            <ArrowRight size={20} color={isDark ? '#FFFFFF' : '#000000'} />
          </TouchableOpacity>
        ) : (
          <View className="h-10 w-10" />
        )}

        <Text
          className="mx-2 flex-1 text-center text-lg font-extrabold text-black dark:text-white"
          numberOfLines={2}
        >
          {title}
        </Text>

        {right ?? <View className="h-10 w-10" />}
      </View>
    </View>
  );
}

export default ToolHeader;
