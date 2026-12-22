import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { StaticTableViewer, type StaticTableData } from '../../../components/StaticTableViewer';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { useToolPdf } from '../../../hooks/useToolPdf';
import { staticTableReport } from '../../../utils/staticReport';
import { useTheme } from '../../../../../core/theme/ThemeContext';
import transformerData from '../../../data/transformer_protection.json';

const TABLE_DATA = transformerData as StaticTableData;

export default function TransformerScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.transformer');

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

        <Text className="text-xl font-bold text-gray-900 dark:text-white">
          حفاظت ترانسفورماتور
        </Text>

        <ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf({
              title: 'حفاظت ترانسفورماتور',
              sections: [],
              tables: [staticTableReport(TABLE_DATA, 'حفاظت ترانسفورماتور')],
            })
          }
        />
      </View>

      <ScrollView className="flex-1" contentContainerClassName="px-4 py-5 pb-10">
        <StaticTableViewer data={TABLE_DATA} />
      </ScrollView>
    </SafeAreaView>
  );
}
