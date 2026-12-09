import React from 'react';
import type { ImageSourcePropType } from 'react-native';
import { Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Image as ImageIcon } from 'lucide-react-native';
import { useTheme } from '../../../core/theme/ThemeContext';

type PhotoReferenceScreenProps = {
  title: string;
  source: ImageSourcePropType;
  /** File name inside assets/photos/tools, shown so the image is easy to replace. */
  fileName: string;
};

/**
 * Information-only tool: the whole content is one reference image. Bundled
 * assets know their own size, so the frame keeps the real aspect ratio
 * instead of cropping the photo.
 */
export function PhotoReferenceScreen({ title, source, fileName }: PhotoReferenceScreenProps) {
  const router = useRouter();
  const { isDark } = useTheme();

  const size = Image.resolveAssetSource(source);
  const aspectRatio = size && size.width > 0 && size.height > 0 ? size.width / size.height : 0.75;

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

        <Text className="text-lg font-bold text-gray-900 dark:text-white">{title}</Text>

        <View className="h-10 w-10" />
      </View>

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-5 pb-10">
        <View className="items-center gap-2">
          <ImageIcon size={18} color={isDark ? '#93C5FD' : '#1D4ED8'} />
          <Text className="text-right text-xs leading-5 text-gray-500 dark:text-gray-400">
            تصویر مرجع این بخش
          </Text>
        </View>

        <View className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <Image
            source={source}
            resizeMode="contain"
            accessibilityRole="image"
            accessibilityLabel={title}
            style={{ width: '100%', aspectRatio }}
          />
        </View>

        <Text className="text-right text-[10px] leading-5 text-gray-400 dark:text-gray-500">
          {`فایل تصویر: assets/photos/tools/${fileName}`}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default PhotoReferenceScreen;
