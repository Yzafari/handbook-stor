import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** How the CSV reached the user, so the screen can say what happened. */
export type CsvExportResult = 'downloaded' | 'shared' | 'saved';

/**
 * Hands a CSV file to the platform: a browser download on web (where
 * expo-sharing has no share sheet) and the share/save sheet on a phone, with
 * the cache file as the fallback when sharing is unavailable.
 */
export async function exportCsvFile(fileName: string, csv: string): Promise<CsvExportResult> {
  if (Platform.OS === 'web') {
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
      // Revoking straight away cancels the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    return 'downloaded';
  }

  const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!directory) throw new Error('مسیر ذخیرهٔ فایل روی این دستگاه در دسترس نیست.');

  const uri = `${directory}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'text/csv',
      dialogTitle: 'ذخیره یا ارسال فایل CSV',
      UTI: 'public.comma-separated-values-text',
    });

    return 'shared';
  }

  return 'saved';
}
