/**
 * Browser helpers for tool exports: CSV download and printable PDF report.
 * Mirrors the mobile CSV/PDF services (same CSV builders and report HTML).
 */
import { buildReportHtml, type ReportPayload } from './reportHtml.ts';
import { printInBrowser } from '../../safety/printSafetySheet.ts';

export function downloadCsvFile(fileName: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export function printToolReport(payload: ReportPayload): void {
  const html = buildReportHtml(payload, null);
  printInBrowser(html, payload.title);
}
