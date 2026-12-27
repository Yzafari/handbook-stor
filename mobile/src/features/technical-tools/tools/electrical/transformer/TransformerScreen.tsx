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

import { ToolHeader } from '../../../components/ToolHeader';
const TABLE_DATA = transformerData as StaticTableData;

export default function TransformerScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('electrical.transformer');

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader title={"حفاظت ترانسفورماتور"} onBack={() => router.back()} right={<ToolPdfButton
          busy={printing}
          onPress={() =>
            void printPdf({
              title: 'حفاظت ترانسفورماتور',
              sections: [],
              tables: [staticTableReport(TABLE_DATA, 'حفاظت ترانسفورماتور')],
            })
          }
        />} />

      <ScrollView className="flex-1" contentContainerClassName="px-4 py-5 pb-32">
        <StaticTableViewer data={TABLE_DATA} />
      </ScrollView>
    </SafeAreaView>
  );
}
