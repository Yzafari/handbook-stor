import React from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppScreen, Card } from '../../../../features/common/AppScreen';
import { useDesignTokens } from '../../../../core/theme/useDesignTokens';
import { getUi } from '../../../../core/theme/gridhandUi';
import { getOrderInvoice } from '../../../../core/network/market';

export default function InvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isDark, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    getOrderInvoice(String(id))
      .then(setData)
      .catch(() => Alert.alert('خطا', 'فاکتور رسمی برای این سفارش صادر نشده است.'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <AppScreen title="فاکتور رسمی"><ActivityIndicator color={ui.accent} /></AppScreen>;
  if (!data) return <AppScreen title="فاکتور رسمی"><Text style={{ color: ui.text, textAlign }}>فاکتور یافت نشد.</Text></AppScreen>;

  return (
    <AppScreen title="فاکتور رسمی">
      <ScrollView>
        <Card ui={ui}>
          <Text style={{ color: ui.text, fontWeight: '800', textAlign }}>{data.invoiceCode}</Text>
          <Text style={{ color: ui.muted, textAlign }}>{data.jalaliDate} — {data.time}</Text>
          <Text style={{ color: ui.text, textAlign }}>مبلغ نهایی: {data.totalToman} تومان</Text>
          <Text style={{ color: ui.text, textAlign }}>{data.totalTomanWords}</Text>
        </Card>
      </ScrollView>
    </AppScreen>
  );
}