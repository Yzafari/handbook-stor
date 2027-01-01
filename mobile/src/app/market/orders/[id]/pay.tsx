import React from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppScreen, Card } from '../../../../features/common/AppScreen';
import { useDesignTokens } from '../../../../core/theme/useDesignTokens';
import { getUi, type Ui } from '../../../../core/theme/gridhandUi';
import { getMyOrder, payOrder } from '../../../../core/network/market';

export default function OrderPayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const [order, setOrder] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [paying, setPaying] = React.useState(false);

  React.useEffect(() => {
    getMyOrder(String(id))
      .then(setOrder)
      .catch(() => Alert.alert('خطا', 'دریافت سفارش ناموفق بود.'))
      .finally(() => setLoading(false));
  }, [id]);

  const pay = async () => {
    setPaying(true);
    try {
      const res = await payOrder(String(id));
      if (res?.paymentUrl) await Linking.openURL(res.paymentUrl);
    } catch {
      Alert.alert('خطا', 'پرداخت ناموفق بود.');
    } finally {
      setPaying(false);
    }
  };

  if (loading) return <AppScreen title="پرداخت"><ActivityIndicator color={ui.accent} /></AppScreen>;

  return (
    <AppScreen title={`پرداخت سفارش ${order?.code ?? ''}`}>
      <Card ui={ui}>
        <Text style={{ color: ui.text, textAlign }}>مبلغ نهایی: {order?.total?.amount ?? 0} تومان</Text>
        <Pressable onPress={pay} disabled={paying} style={styles.button}>
          <Text style={styles.buttonText}>{paying ? 'در حال پردازش...' : 'پرداخت'}</Text>
        </Pressable>
      </Card>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  button: { marginTop: 12, height: 46, borderRadius: 14, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: '800' },
});