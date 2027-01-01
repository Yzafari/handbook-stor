import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { redeemRecoveryCode } from '../core/network/deviceAuth';
import { apiErrorMessage } from '../core/network/errors';

export default function RecoveryScreen() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/login' as any);
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const redeem = async () => {
    if (!identifier.trim() || !code.trim()) {
      setError('شناسه حساب و کد بازیابی را وارد کنید.');
      return;
    }
    setLoading(true); setError(''); setStatus('');
    try {
      await redeemRecoveryCode(identifier.trim(), code.trim());
      setStatus('بازیابی انجام شد. حالا می‌توانید با ورود بدون رمز وارد شوید.');
    } catch (e: any) {
      setError(apiErrorMessage(e, 'کد بازیابی نامعتبر است یا منقضی شده است.'));
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.backBtn} onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="بازگشت">
          <ChevronRight size={22} color="#8CC8FF" />
          <Text style={styles.linkText}>بازگشت</Text>
        </Pressable>
        <Text style={styles.title}>بازیابی دستگاه</Text>
        <Text style={styles.info}>
          اگر دستگاه مورد اعتماد خود را از دست داده‌اید، یکی از کدهای بازیابی یک‌بارمصرف را وارد کنید تا این دستگاه به‌عنوان دستگاه مورد اعتماد فعال شود. این کد فقط برای بازیابی حساب و بالا بردن امنیت است و هر کد فقط یک بار قابل استفاده است.
        </Text>
        <TextInput
          style={styles.input}
          value={identifier}
          onChangeText={setIdentifier}
          placeholder="شناسه حساب (شماره موبایل یا ایمیل)"
          placeholderTextColor="rgba(255,255,255,0.45)"
          textAlign="right"
        />
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={setCode}
          placeholder="کد بازیابی"
          placeholderTextColor="rgba(255,255,255,0.45)"
          textAlign="right"
          autoCapitalize="characters"
        />
        <Pressable style={[styles.btn, loading && styles.disabled]} onPress={redeem} disabled={loading}>
          {loading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.btnText}>فعال‌سازی دستگاه</Text>}
        </Pressable>
        {!!status && <Text style={styles.success}>{status}</Text>}
        {!!error && <Text style={styles.err}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B1220' },
  content: { padding: 24, paddingBottom: 40 },
  backBtn: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: 4, paddingVertical: 6, marginBottom: 4 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', marginBottom: 12, textAlign: 'right' },
  info: { color: '#CBD5E1', fontSize: 13, lineHeight: 22, marginBottom: 14, textAlign: 'right', backgroundColor: '#0F1B2D', borderRadius: 14, padding: 12 },
  input: { backgroundColor: '#1F2937', color: '#fff', padding: 14, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#334155' },
  btn: { backgroundColor: '#18D68C', padding: 14, borderRadius: 12, alignItems: 'center', marginBottom: 12 },
  disabled: { opacity: 0.6 },
  btnText: { color: '#04140E', fontWeight: '800', fontSize: 15 },
  success: { color: '#34D399', fontSize: 13, lineHeight: 21, textAlign: 'right', marginTop: 6 },
  err: { color: '#F87171', marginTop: 10, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  linkText: { color: '#8CC8FF', fontWeight: '700', fontSize: 13 },
});
