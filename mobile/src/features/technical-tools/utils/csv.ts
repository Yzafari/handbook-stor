/**
 * Shared CSV building blocks for the technical tools.
 *
 * Pure functions only (no React Native imports), so Node unit tests can check
 * the exact file a tool hands to Excel. Every document is UTF-8 with a BOM and
 * CRLF line endings, and every number is written with Latin digits so Excel
 * treats the cell as a number rather than text.
 */

export type CsvSection = {
  /** Block title on its own row, e.g. "جمع کل". */
  heading?: string;
  /** Column labels; omit for label/value blocks. */
  columns?: string[];
  rows: (string | number)[][];
};

/** CSV cell: quotes doubled, anything with a comma or a line break quoted. */
export function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvRow(cells: (string | number)[]): string {
  return cells.map(csvCell).join(',');
}

/** Latin digits with up to six decimals, so Excel reads the cell as a number. */
export function csvNumber(value: number, digits = 6): string {
  if (!Number.isFinite(value)) return '';
  return String(Number(value.toFixed(digits)));
}

/**
 * File name for a tool export, e.g. "feeder-analysis-2026-12-01-0655.csv".
 * The timestamp keeps repeated exports from overwriting each other.
 */
export function csvFileName(prefix: string, stamp: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${prefix}-${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())}-${pad(
    stamp.getHours()
  )}${pad(stamp.getMinutes())}.csv`;
}

/**
 * One Excel document: the title, the generation date, then each block
 * separated by one empty row. Line items first, totals after, so the
 * spreadsheet carries the same numbers as the on-screen report.
 */
export function buildCsvDocument(
  title: string,
  sections: CsvSection[],
  generatedAt: Date = new Date()
): string {
  const day = Number.isNaN(generatedAt.getTime()) ? '' : generatedAt.toISOString().slice(0, 10);
  const lines: string[] = [title, csvRow(['تاریخ', day])];

  for (const section of sections) {
    lines.push('');
    if (section.heading) lines.push(section.heading);
    if (section.columns) lines.push(csvRow(section.columns));
    for (const row of section.rows) lines.push(csvRow(row));
  }

  // The BOM keeps Persian text intact when the file is opened in Excel.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
