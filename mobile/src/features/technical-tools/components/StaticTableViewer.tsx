import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

export type StaticTableColumn = {
  key: string;
  label: string;
  /** Column width in points. Falls back to DEFAULT_COLUMN_WIDTH. */
  width?: number;
};

export type StaticTableRow = Record<string, string | number>;

export type StaticTableData = {
  title: string;
  unit?: string;
  columns: StaticTableColumn[];
  rows: StaticTableRow[];
};

type StaticTableViewerProps = {
  data: StaticTableData;
};

const DEFAULT_COLUMN_WIDTH = 130;

function formatCell(value: string | number | undefined): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'number' && Number.isNaN(value)) return '—';
  return String(value);
}

export function StaticTableViewer({ data }: StaticTableViewerProps) {
  const { title, unit, columns, rows } = data;
  const lastColumnIndex = columns.length - 1;
  const [availableWidth, setAvailableWidth] = useState(0);
  const totalWidth = columns.reduce(
    (sum, column) => sum + (column.width ?? DEFAULT_COLUMN_WIDTH),
    0
  );
  // A wide table would cut its columns on a narrow phone. In that case every
  // row becomes a card, so all labels and values stay readable without scrolling.
  const useCards = availableWidth > 0 && totalWidth > availableWidth + 1;

  return (
    <View
      className="gap-3"
      onLayout={(event) => {
        const next = Math.floor(event.nativeEvent.layout.width);
        if (next !== availableWidth) setAvailableWidth(next);
      }}
    >
      <View className="gap-1">
        <Text className="text-right text-lg font-extrabold text-black dark:text-white">
          {title}
        </Text>
        {unit ? (
          <Text className="text-right text-sm font-bold text-black dark:text-white">
            واحد مقادیر: {unit}
          </Text>
        ) : null}
      </View>

      {useCards ? (
        <View className="gap-2">
          {rows.map((row, rowIndex) => {
            const first = columns[0];
            return (
              <View
                key={rowIndex}
                className="gap-2 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900"
              >
                {first ? (
                  <View className="gap-0.5">
                    <Text className="text-right text-sm font-bold text-black dark:text-white">
                      {first.label}
                    </Text>
                    <Text
                      className="text-right text-lg font-black text-black dark:text-white"
                      style={{ fontSize: 18, fontWeight: '900', flexWrap: 'wrap' }}
                    >
                      {formatCell(row[first.key])}
                    </Text>
                  </View>
                ) : null}

                {columns.slice(1).map((column) => (
                  <View
                    key={column.key}
                    className="flex-row items-center justify-between gap-3 rounded-xl bg-gray-100 px-3 py-2 dark:bg-gray-800"
                    style={{ flexDirection: 'row' }}
                  >
                    <Text
                      className="flex-1 text-right text-sm font-bold text-black dark:text-white"
                      style={{ fontSize: 14, flexWrap: 'wrap' }}
                    >
                      {column.label}
                    </Text>
                    <Text
                      className="text-right text-base font-extrabold text-black dark:text-white"
                      style={{ fontSize: 16, flexWrap: 'wrap', flexShrink: 1 }}
                    >
                      {formatCell(row[column.key])}
                    </Text>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerClassName="pb-1">
          <View className="overflow-hidden rounded-2xl border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900">
            <View
              className="flex-row border-b border-gray-300 bg-gray-100 dark:border-gray-700 dark:bg-gray-800"
              style={{ flexDirection: 'row' }}
            >
              {columns.map((column, index) => (
                <View
                  key={column.key}
                  style={{ width: column.width ?? DEFAULT_COLUMN_WIDTH }}
                  className={
                    index < lastColumnIndex
                      ? 'justify-center border-l border-gray-300 px-3 py-3 dark:border-gray-700'
                      : 'justify-center px-3 py-3'
                  }
                >
                  <Text
                    className="text-right text-sm font-extrabold text-black dark:text-white"
                    style={{ fontSize: 15, fontWeight: '800', flexWrap: 'wrap' }}
                  >
                    {column.label}
                  </Text>
                </View>
              ))}
            </View>

            {rows.map((row, rowIndex) => (
              <View
                key={rowIndex}
                className={
                  rowIndex < rows.length - 1
                    ? 'flex-row border-b border-gray-300 dark:border-gray-700'
                    : 'flex-row'
                }
                style={{ flexDirection: 'row' }}
              >
                {columns.map((column, index) => (
                  <View
                    key={column.key}
                    style={{ width: column.width ?? DEFAULT_COLUMN_WIDTH }}
                    className={
                      index < lastColumnIndex
                        ? 'justify-center border-l border-gray-300 px-3 py-3 dark:border-gray-700'
                        : 'justify-center px-3 py-3'
                    }
                  >
                    <Text
                      className="text-right text-base font-extrabold text-black dark:text-white"
                      style={{ fontSize: 16, fontWeight: '800', flexWrap: 'wrap' }}
                    >
                      {formatCell(row[column.key])}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

export default StaticTableViewer;
