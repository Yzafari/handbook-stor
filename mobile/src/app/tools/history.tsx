import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { FileDown, RefreshCw } from 'lucide-react-native';
import { AppScreen } from '../../features/common/AppScreen';
import { getCalculationHistory, type CalculationHistoryRecord } from '../../features/technical-tools/services/history.service';
import { printToolReport } from '../../features/technical-tools/services/pdfReport.service';
import FloatingCalculator from '../../features/technical-tools/components/FloatingCalculator';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

export default function CalculationHistoryScreen() {
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [rows, setRows] = useState<CalculationHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await getCalculationHistory()); }
    catch { setRows([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const exportPdf = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printToolReport({
        title: 'تاریخچهٔ محاسبات',
        subtitle: 'محاسبات ابزارهای فنی ذخیره‌شده روی همین دستگاه',
        sections: [
          {
            title: 'محاسبات ذخیره‌شده',
            rows: rows.length
              ? rows.map((row) => ({
                  label: row.calculatorId,
                  value: `${new Date(row.createdAt).toLocaleString('fa-IR')} | ورودی: ${JSON.stringify(row.inputs)} | نتیجه: ${JSON.stringify(row.result)}`,
                }))
              : [{ label: 'وضعیت', value: 'هنوز محاسبه‌ای ثبت نشده است.' }],
          },
        ],
      });
    } catch (caught) {
      Alert.alert('خطا در ساخت گزارش', caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <AppScreen
        title="تاریخچهٔ محاسبات"
        subtitle="محاسبات ابزارهای فنی روی همین گوشی ذخیره می‌شوند."
        largeText
      >
        <View style={[styles.actions, { flexDirection: rowDirection }]}>
          <Pressable onPress={() => void load()} style={[styles.refresh, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}>
            <RefreshCw size={14} color={ui.blue} />
            <Text style={{ color: ui.blue, fontWeight: '700', fontSize: 14 }}>بروزرسانی</Text>
          </Pressable>
          <Pressable
            onPress={() => void exportPdf()}
            accessibilityRole="button"
            accessibilityLabel="دریافت PDF"
            style={[styles.refresh, { flexDirection: rowDirection, backgroundColor: '#7C3AED', borderColor: '#7C3AED', opacity: printing ? 0.6 : 1 }]}
          >
            <FileDown size={14} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
              {printing ? 'در حال ساخت…' : 'دریافت PDF'}
            </Text>
          </Pressable>
        </View>

        {loading && <ActivityIndicator color={ui.accent} style={{ marginTop: 24 }} />}
        {!loading && rows.length === 0 && (
          <Text style={{ color: ui.muted, textAlign, marginTop: 20, fontSize: 16 }}>هنوز محاسبه‌ای ثبت نشده است.</Text>
        )}

        {rows.map(row => (
          <View key={row.calculationId} style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
            <Text style={[styles.id, { color: ui.text, textAlign }]}>{row.calculatorId}</Text>
            <Text style={[styles.inputs, { color: ui.muted }]}>{JSON.stringify(row.inputs)}</Text>
            <Text style={[styles.result, { color: ui.accent, textAlign }]}>{JSON.stringify(row.result)}</Text>
            <Text style={[styles.date, { color: ui.muted, textAlign }]}>{new Date(row.createdAt).toLocaleString('fa-IR')}</Text>
          </View>
        ))}
      </AppScreen>
      <FloatingCalculator />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  actions: { alignItems: 'center', gap: 8, marginBottom: 14 },
  refresh: { alignSelf: 'flex-start', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 9 },
  id: { fontSize: 14, fontWeight: '800', writingDirection: 'ltr' },
  inputs: { fontSize: 13, marginTop: 6, writingDirection: 'ltr' },
  result: { fontSize: 15, fontWeight: '800', marginTop: 4, writingDirection: 'ltr' },
  date: { fontSize: 12, marginTop: 6 },
});
