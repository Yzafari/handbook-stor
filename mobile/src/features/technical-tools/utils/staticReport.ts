import type { StaticTableData } from '../components/StaticTableViewer';
import type { ReportTable } from './reportHtml';

/** Turns a static multi-column tool table into a print table with the same columns. */
export function staticTableReport(data: StaticTableData, title: string): ReportTable {
  return {
    title: data.title || title,
    columns: data.columns.map((column) => column.label),
    rows: data.rows.map((row) =>
      data.columns.map((column) => {
        const value = row[column.key];
        return value === undefined || value === null ? '—' : String(value);
      })
    ),
    note: data.unit ? `واحد مقادیر: ${data.unit}` : undefined,
  };
}
