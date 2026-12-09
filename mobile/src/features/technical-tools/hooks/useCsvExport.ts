import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { csvFileName } from '../utils/csv';
import { exportCsvFile, type CsvExportResult } from '../services/csvReport.service';

/** What the user is told after the file left the app. */
const OUTCOME_MESSAGES: Record<CsvExportResult, string> = {
  downloaded: 'فایل CSV (قابل باز شدن در اکسل) دانلود شد.',
  shared: 'فایل CSV ساخته شد؛ از پنجرهٔ بازشده ذخیره یا ارسال کنید.',
  saved: 'فایل CSV در حافظهٔ دستگاه ذخیره شد.',
};

/** Builds the document for one export; the stamp keeps repeated files apart. */
export type CsvBuild = (stamp: Date) => string;

/**
 * One export flow for every tool: build the document, hand it to the platform
 * and report the outcome. Screens only supply the file prefix and the builder,
 * so the busy flag, the messages and the error path stay identical.
 *
 * Pass `onError` to show the failure inline instead of the alert.
 */
export function useCsvExport(onError?: (message: string) => void) {
  const [csvBusy, setCsvBusy] = useState(false);
  const busyRef = useRef(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const exportCsv = useCallback(async (prefix: string, build: CsvBuild) => {
    if (busyRef.current) return;

    busyRef.current = true;
    setCsvBusy(true);
    try {
      const stamp = new Date();
      const outcome = await exportCsvFile(csvFileName(prefix, stamp), build(stamp));
      Alert.alert('خروجی اکسل (CSV)', OUTCOME_MESSAGES[outcome]);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'ساخت فایل CSV ناموفق بود.';
      if (onErrorRef.current) onErrorRef.current(message);
      else Alert.alert('خطا در ساخت CSV', message);
    } finally {
      busyRef.current = false;
      setCsvBusy(false);
    }
  }, []);

  return { csvBusy, exportCsv };
}