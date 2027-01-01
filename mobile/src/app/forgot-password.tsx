import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { getPasswordRecoveryStatus, requestPasswordReset } from '../core/network/auth';
import { api } from '../core/network/api';
import { apiErrorMessage } from '../core/network/errors';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showTicket, setShowTicket] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('مشکل در ورود به برنامه');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketContact, setTicketContact] = useState('');
  const [ticketStatus, setTicketStatus] = useState('');
  const [ticketError, setTicketError] = useState('');
  const [ticketLoading, setTicketLoading] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/login' as any);
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    getPasswordRecoveryStatus()
      .then((data) => { if (active) setEmailEnabled(Boolean(data.emailRecoveryEnabled)); })
      .catch(() => { if (active) setEmailEnabled(false); });
    return () => { active = false; };
  }, []);

  const submit = async () => {
    if (!identifier.trim()) { setError('ایمیل یا شماره موبایل حساب را وارد کنید.'); return; }
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await requestPasswordReset(identifier);
      setMessage(result.message || 'اگر حسابی با این مشخصات وجود داشته باشد و ایمیل معتبری داشته باشد، لینک بازیابی ارسال می‌شود.');
    } catch (e: any) {
      setError(apiErrorMessage(e, 'ارسال درخواست بازیابی انجام نشد.'));
    } finally { setLoading(false); }
  };

  const sendTicket = async () => {
    if (!ticketSubject.trim() || !ticketMessage.trim()) { setTicketError('موضوع و متن پیام را کامل کنید.'); return; }
    setTicketLoading(true); setTicketError(''); setTicketStatus('');
    try {
      const response = await api.post('/tickets', {
        subject: ticketSubject.trim(),
        message: ticketMessage.trim(),
        category: 'Login',
        guest_identifier: ticketContact.trim() || identifier.trim(),
      });
      const code = response.data?.data?.tracking_code || '';
      setTicketStatus(code ? `تیکت برای ادمین و مدیر ارشد ارسال شد. کد پیگیری: ${code}` : 'تیکت برای ادمین و مدیر ارشد ارسال شد.');
      setTicketMessage('');
    } catch (e: any) {
      setTicketError(apiErrorMessage(e, 'ارسال تیکت انجام نشد.'));
    } finally { setTicketLoading(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.backBtn} onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="بازگشت">
          <ChevronRight size={22} color="#8CC8FF" />
          <Text style={styles.linkText}>بازگشت</Text>
        </Pressable>
        <Text style={styles.title}>بازیابی رمز عبور</Text>
        <Text style={styles.info}>
          {emailEnabled
            ? 'ایمیل یا شماره موبایل حساب خود را وارد کنید. اگر حساب ایمیل معتبر داشته باشد، لینک یک‌بارمصرف بازیابی رمز فرستاده می‌شود.'
            : 'ارسال خودکار لینک بازیابی با ایمیل فعال نیست. ادمین یا مدیر ارشد می‌تواند از پنل مدیریت لینک بازیابی صادر کند. می‌توانید از همین صفحه تیکت هم بفرستید.'}
        </Text>
        <TextInput style={styles.input} value={identifier} onChangeText={setIdentifier} placeholder="ایمیل یا شماره موبایل" placeholderTextColor="rgba(255,255,255,0.45)" textAlign="right" autoCapitalize="none" />
        <Pressable style={[styles.btn, loading && styles.disabled]} onPress={submit} disabled={loading}>
          {loading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.btnText}>ارسال درخواست بازیابی</Text>}
        </Pressable>
        {!!message && <Text style={styles.success}>{message}</Text>}
        {!!error && <Text style={styles.err}>{error}</Text>}

        <Pressable style={styles.secondary} onPress={() => setShowTicket((v) => !v)}>
          <Text style={styles.linkText}>مشکل در ورود دارید؟ ارسال تیکت به ادمین و مدیر ارشد</Text>
        </Pressable>
        {showTicket && (
          <View style={styles.ticketBox}>
            <TextInput style={styles.input} value={ticketContact} onChangeText={setTicketContact} placeholder="شماره موبایل یا ایمیل (برای پیگیری)" placeholderTextColor="rgba(255,255,255,0.45)" textAlign="right" autoCapitalize="none" />
            <TextInput style={styles.input} value={ticketSubject} onChangeText={setTicketSubject} placeholder="موضوع" placeholderTextColor="rgba(255,255,255,0.45)" textAlign="right" />
            <TextInput style={[styles.input, styles.multiline]} value={ticketMessage} onChangeText={setTicketMessage} placeholder="مشکل ورود خود را توضیح دهید." placeholderTextColor="rgba(255,255,255,0.45)" textAlign="right" multiline />
            <Pressable style={[styles.btn, ticketLoading && styles.disabled]} onPress={sendTicket} disabled={ticketLoading}>
              {ticketLoading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.btnText}>ارسال تیکت</Text>}
            </Pressable>
            {!!ticketStatus && <Text style={styles.success}>{ticketStatus}</Text>}
            {!!ticketError && <Text style={styles.err}>{ticketError}</Text>}
          </View>
        )}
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
  multiline: { minHeight: 100, textAlignVertical: 'top' },
  btn: { backgroundColor: '#18D68C', padding: 14, borderRadius: 12, alignItems: 'center', marginBottom: 12 },
  disabled: { opacity: 0.6 },
  btnText: { color: '#04140E', fontWeight: '800', fontSize: 15 },
  success: { color: '#34D399', fontSize: 13, lineHeight: 21, textAlign: 'right', marginTop: 6 },
  err: { color: '#F87171', marginTop: 10, fontSize: 13, lineHeight: 21, textAlign: 'right' },
  linkText: { color: '#8CC8FF', fontWeight: '700', fontSize: 13 },
  secondary: { paddingVertical: 12, alignItems: 'center' },
  ticketBox: { marginTop: 8 },
});
