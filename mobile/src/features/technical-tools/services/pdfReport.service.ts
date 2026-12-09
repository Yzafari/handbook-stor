import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { buildReportHtml, type ReportPayload } from '../utils/reportHtml';

/** Handbook cover photo, reused as the faint page background of every report. */
const HANDBOOK_BACKGROUND = require('../../../../assets/photos/hero.jpg');

async function loadBackgroundDataUri(): Promise<string | null> {
  try {
    const asset = Asset.fromModule(HANDBOOK_BACKGROUND);
    await asset.downloadAsync();

    const uri = asset.localUri ?? asset.uri;
    if (!uri) return null;

    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    return `data:image/jpeg;base64,${base64}`;
  } catch {
    // A missing background must never block the report itself.
    return null;
  }
}

/**
 * Renders the report to a PDF and opens the share/save sheet. When sharing is
 * unavailable (e.g. some emulators) it falls back to the system print dialog.
 */
export async function printToolReport(payload: ReportPayload): Promise<void> {
  const background = await loadBackgroundDataUri();
  const html = buildReportHtml(payload, background);
  const { uri } = await Print.printToFileAsync({ html });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'ذخیره یا پرینت گزارش PDF',
      UTI: 'com.adobe.pdf',
    });

    return;
  }

  await Print.printAsync({ html });
}