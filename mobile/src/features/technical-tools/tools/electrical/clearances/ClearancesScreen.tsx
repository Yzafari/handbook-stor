import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ToolPdfButton } from '../../../components/ToolPdfButton';
import { ToolHeader } from '../../../components/ToolHeader';
import { useToolPdf } from '../../../hooks/useToolPdf';
import type { ReportTable } from '../../../utils/reportHtml';
import clearancesData from '../../../data/clearances_table.json';

type Level = { key: string; label: string };
type ClearanceRow = { id: number; condition: string; clearances: Record<string, number> };
type TableBlock = {
  title: string;
  note?: string;
  unit: string;
  voltage_levels: Level[];
  rows: ClearanceRow[];
};

const TABLE: TableBlock = {
  title: clearancesData.title,
  note: (clearancesData as { note?: string }).note,
  unit: clearancesData.unit,
  voltage_levels: clearancesData.voltage_levels as Level[],
  rows: clearancesData.rows as ClearanceRow[],
};

function formatClearance(value: number | undefined): string {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) return '—';
  return `${Number(Number(value).toFixed(2))}`;
}

function ClearanceTable({ table }: { table: TableBlock }) {
  return (
    <View className="gap-3">
      <Text className="text-right text-lg font-black text-black dark:text-white">{table.title}</Text>
      {table.note ? (
        <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
          {table.note}
        </Text>
      ) : null}

      {table.rows.map((row) => (
        <View
          key={row.id}
          className="gap-2 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900"
        >
          <Text
            className="text-right text-base font-extrabold leading-7 text-black dark:text-white"
            style={{ flexWrap: 'wrap' }}
          >
            {row.condition}
          </Text>

          {table.voltage_levels.map((level, index) => (
            <View
              key={level.key}
              className={`flex-row items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${
                index % 2 === 0 ? 'bg-gray-100 dark:bg-gray-800' : 'bg-gray-50 dark:bg-gray-900'
              }`}
              style={{ flexDirection: 'row' }}
            >
              <Text
                className="flex-1 text-right text-sm font-bold leading-6 text-black dark:text-white"
                style={{ flexWrap: 'wrap' }}
              >
                {level.label}
              </Text>
              <Text
                className="text-xl font-black text-black dark:text-white"
                style={{ fontSize: 22, fontWeight: '900' }}
              >
                {formatClearance(row.clearances[level.key])}
                <Text className="text-base font-extrabold text-black dark:text-white"> {table.unit}</Text>
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function toReportTable(table: TableBlock): ReportTable {
  return {
    title: table.title,
    columns: ['شرح', ...table.voltage_levels.map((level) => level.label)],
    rows: table.rows.map((row) => [
      row.condition,
      ...table.voltage_levels.map((level) => `${formatClearance(row.clearances[level.key])} ${table.unit}`),
    ]),
    note: table.note,
  };
}

export default function ClearancesScreen() {
  const router = useRouter();
  const { printing, printPdf } = useToolPdf('electrical.clearances');

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ToolHeader
        title="حریم هوایی هادی"
        onBack={() => router.back()}
        right={
          <ToolPdfButton
            busy={printing}
            onPress={() =>
              void printPdf({
                title: 'حریم هوایی هادی',
                sections: [],
                tables: [toReportTable(TABLE)],
                notes: ['جدول «حریم افقی خطوط برق» فاصله از فاز کناری را بر حسب رده ولتاژ نشان می‌دهد.'],
              })
            }
          />
        }
      />

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-5 pb-32">
        <ClearanceTable table={TABLE} />

        <Text className="text-right text-sm font-semibold leading-6 text-black dark:text-white">
          واحد همه مقادیر: متر (m).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
