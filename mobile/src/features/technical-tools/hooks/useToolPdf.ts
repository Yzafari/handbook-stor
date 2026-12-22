import { useState } from 'react';
import { Alert } from 'react-native';
import { findTool } from '../registry/tools.registry';
import { printToolReport } from '../services/pdfReport.service';
import type { ReportPayload } from '../utils/reportHtml';

/** One PDF flow for every tool screen: guard, branded title fallback, error alert. */
export function useToolPdf(toolId: string) {
  const [printing, setPrinting] = useState(false);
  const tool = findTool(toolId);

  const printPdf = async (payload: ReportPayload | null) => {
    if (printing) return;
    if (!payload) {
      Alert.alert('ابتدا محاسبه کنید', 'برای دریافت PDF، ابتدا محاسبه را انجام دهید.');
      return;
    }
    setPrinting(true);
    try {
      await printToolReport({
        ...payload,
        title: payload.title || tool?.name || 'گزارش',
        subtitle: payload.subtitle || tool?.description,
      });
    } catch (caught) {
      Alert.alert('خطا در ساخت گزارش', caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.');
    } finally {
      setPrinting(false);
    }
  };

  return { printing, printPdf };
}
