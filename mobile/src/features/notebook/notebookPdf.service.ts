import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { buildNotebookHtml, type NotebookPdfAttachment, type NotebookPdfEntry } from './notebookHtml';
import { resolveMediaUrl } from '../../core/network/notebook';
import type { NotebookAttachment } from '../../core/offline/repository';

type EntryLike = {
  title: string;
  body: string;
  category?: string;
  createdAt?: string;
  updatedAt?: string;
  attachments?: NotebookAttachment[];
};

function mimeFromName(name = ''): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

async function toDataUri(uri: string, mimeType?: string): Promise<string | null> {
  try {
    if (uri.startsWith('data:')) return uri;
    let localUri = uri;
    if (!/^(file:|content:)/i.test(uri)) {
      const directory = `${FileSystem.cacheDirectory ?? ''}notebook-pdf/`;
      await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});
      const name = uri.split('/').pop()?.split('?')[0]?.replace(/[^A-Za-z0-9._-]/g, '_') || `image-${Date.now()}.jpg`;
      localUri = `${directory}${name}`;
      const info = await FileSystem.getInfoAsync(localUri).catch(() => ({ exists: false } as any));
      if (!info.exists) {
        await FileSystem.downloadAsync(resolveMediaUrl(uri), localUri);
      }
    }
    const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
    const mime = mimeType && mimeType.startsWith('image/') ? mimeType : mimeFromName(localUri);
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

async function resolveEntryAttachments(attachments: NotebookAttachment[] | undefined): Promise<NotebookPdfAttachment[]> {
  const list = Array.isArray(attachments) ? attachments : [];
  const resolved: NotebookPdfAttachment[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (item.kind === 'image' || item.mimeType?.startsWith('image/')) {
      const dataUri = await toDataUri(item.url, item.mimeType);
      resolved.push({
        id: item.id || `att-${index + 1}`,
        kind: 'image',
        src: dataUri || undefined,
        unavailable: !dataUri,
        name: item.name || `تصویر ${index + 1}`,
        caption: item.caption || '',
      });
    } else {
      resolved.push({
        id: item.id || `att-${index + 1}`,
        kind: 'file',
        name: item.name || `فایل ${index + 1}`,
        caption: item.caption || '',
      });
    }
  }
  return resolved;
}

export async function buildNotebookPdfHtml(entries: EntryLike[], title: string): Promise<string> {
  const resolvedEntries: NotebookPdfEntry[] = [];
  for (const entry of entries) {
    resolvedEntries.push({
      title: entry.title,
      body: entry.body,
      category: entry.category,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      attachments: await resolveEntryAttachments(entry.attachments),
    });
  }
  return buildNotebookHtml({ entries: resolvedEntries, title, generatedAt: new Date() });
}

/**
 * Builds a real PDF file from the note HTML and opens the share/save sheet.
 * Returns the local PDF file URI.
 */
export async function exportNotebookPdf(entries: EntryLike[], title = 'دفترچه فنی'): Promise<string> {
  const html = await buildNotebookPdfHtml(entries, title);

  if (Platform.OS === 'web') {
    // expo-print on web opens the browser print dialog, where the user saves a PDF.
    await Print.printAsync({ html });
    return '';
  }

  const { uri } = await Print.printToFileAsync({ html });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'ذخیره یا ارسال خروجی PDF',
      UTI: 'com.adobe.pdf',
    });
  } else {
    await Print.printAsync({ html });
  }
  return uri;
}
