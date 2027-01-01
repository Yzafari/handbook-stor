import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { apiErrorMessage } from '../core/network/errors';
import { initLogin, claimApprovedLogin, verifySecurityAnswer } from '../core/network/deviceAuth';
import { subscribeToPendingLoginStatus, resetPendingLoginDeduper } from '../core/push/notificationBridge';
import { useAuth } from '../core/auth/AuthContext';
import PendingLoginApproval, { pendingLoginErrorMessage } from '../features/auth/PendingLoginApproval';

const DEFAULT_TTL_MS = 5 * 60 * 1000;

function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function PasswordlessLoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { completePasswordlessLogin } = useAuth();
  const routePendingId = params.pendingLoginId ? String(params.pendingLoginId) : null;

  const [identifier, setIdentifier] = useState('');
  const [pendingLoginId, setPendingLoginId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState('');
  const [securityAnswer, setSecurityAnswer] = useState('');
  const claimingRef = useRef(false);
  const remainingRef = useRef<string | null>(null);

  // Back to the login screen (or previous screen) from every state of this page.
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

  const expiryMs = useMemo(() => {
    if (expiresAt) {
      const parsed = new Date(expiresAt).getTime();
      if (Number.isFinite(parsed)) return parsed;
    }
    if (startedAt) return startedAt + DEFAULT_TTL_MS;
    return null;
  }, [expiresAt, startedAt]);
  remainingRef.current = expiryMs ? formatRemaining(Math.floor(Math.max(0, expiryMs - now) / 1000)) : null;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Initiating device: wait for approval from a trusted device, then claim the
  // session with this device's key. Status polling stops on terminal states.
  useEffect(() => {
    if (!pendingLoginId) return undefined;
    claimingRef.current = false;
    const unsubscribe = subscribeToPendingLoginStatus(pendingLoginId, async (update) => {
      if (update.status === 'PENDING') {
        if (update.expiresAt) setExpiresAt(update.expiresAt);
        setStatus('pending');
        return;
      }
      if (update.status === 'APPROVED') {
        if (claimingRef.current) return;
        claimingRef.current = true;
        setStatus('claiming');
        setError('');
        try {
          const verified = await claimApprovedLogin(pendingLoginId);
          const accessToken = String(verified?.access_token || verified?.accessToken || '');
          const refreshToken = String(verified?.refresh_token || verified?.refreshToken || '');
          if (!accessToken || !refreshToken) throw new Error('پاسخ تأیید ورود از سرور معتبر نیست');
          await completePasswordlessLogin({ accessToken, refreshToken });
          resetPendingLoginDeduper(pendingLoginId);
          setStatus('verified');
          router.replace('/' as any);
        } catch (caught: any) {
          setStatus('error');
          setError(pendingLoginErrorMessage(caught));
        }
        return;
      }
      if (update.status === 'REJECTED') {
        setStatus('rejected');
        setError('درخواست ورود از دستگاه مورد اعتماد رد شد.');
        return;
      }
      if (update.status === 'EXPIRED') {
        setStatus('expired');
        setError('مهلت درخواست ورود تمام شد. دوباره تلاش کنید.');
        return;
      }
      if (update.status === 'CONSUMED') {
        setStatus('consumed');
        setError('این درخواست ورود قبلاً تکمیل شده است. دوباره تلاش کنید.');
        return;
      }
      setStatus('error');
      setError('وضعیت درخواست ورود نامعتبر است یا پیدا نشد.');
    }, { expiresAt });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLoginId]);

  const start = async () => {
    setLoading(true); setError(''); setStatus('');
    try {
      const res = await initLogin(identifier.trim());
      if (res?.requires_security_answer) {
        setSecurityQuestion(String(res.security_question || ''));
        setSecurityAnswer('');
        setStatus('security_answer');
        setError('');
      } else if (res?.requires_activation_code) {
        setStatus('requires_activation_code');
        setError('این حساب هنوز دستگاه مورد اعتماد ندارد یا سوال امنیتی برای آن ثبت نشده است. ابتدا با کد فعال‌سازی وارد شوید یا از پشتیبانی کد فعال‌سازی بگیرید.');
      } else if (res?.pending_login_id) {
        const id = String(res.pending_login_id);
        resetPendingLoginDeduper(id);
        setPendingLoginId(id);
        setStartedAt(Date.now());
        setExpiresAt(res?.expires_at ?? res?.expiresAt ?? null);
        setStatus('pending');
      } else {
        setStatus('unknown');
        setError('پاسخ سرور برای ورود بدون رمز نامعتبر است.');
      }
    } catch (e: any) {
      setError(apiErrorMessage(e, 'ورود بدون رمز انجام نشد.'));
    } finally { setLoading(false); }
  };

  const submitSecurityAnswer = async () => {
    if (!securityAnswer.trim()) {
      setError('پاسخ سوال امنیتی را وارد کنید.');
      return;
    }
    setLoading(true); setError('');
    try {
      const res = await verifySecurityAnswer(identifier.trim(), securityAnswer.trim());
      if (res?.pending_login_id) {
        const id = String(res.pending_login_id);
        resetPendingLoginDeduper(id);
        setPendingLoginId(id);
        setStartedAt(Date.now());
        setExpiresAt(res?.expires_at ?? res?.expiresAt ?? null);
        setStatus('pending');
      } else {
        setStatus('unknown');
        setError('پاسخ سرور برای تأیید سوال امنیتی نامعتبر است.');
      }
    } catch (e: any) {
      setError(apiErrorMessage(e, 'پاسخ سوال امنیتی نادرست است.'));
    } finally { setLoading(false); }
  };

  const reset = () => {
    setPendingLoginId(null);
    setExpiresAt(null);
    setStartedAt(null);
    setStatus('');
    setError('');
    setSecurityQuestion('');
    setSecurityAnswer('');
  };

  if (routePendingId) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable style={styles.backBtn} onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="بازگشت">
            <ChevronRight size={22} color="#8CC8FF" />
            <Text style={styles.linkText}>بازگشت</Text>
          </Pressable>
          <Text style={styles.title}>تأیید ورود دستگاه جدید</Text>
          <PendingLoginApproval
            pendingLoginId={routePendingId}
            onResolved={(result) => {
              resetPendingLoginDeduper(routePendingId);
              if (result === 'approved') router.replace('/' as any);
            }}
          />
          <Pressable style={styles.linkBtn} onPress={() => router.replace('/' as any)}>
            <Text style={styles.linkText}>بازگشت</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const isWaiting = status === 'pending' || status === 'claiming';
  const isExpired = status === 'expired' || (isWaiting && expiryMs != null && now >= expiryMs);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.backBtn} onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="بازگشت">
          <ChevronRight size={22} color="#8CC8FF" />
          <Text style={styles.linkText}>بازگشت</Text>
        </Pressable>
        <Text style={styles.title}>ورود بدون رمز</Text>
        <Text style={styles.info}>
          در ورود بدون رمز، رمز عبور ارسال نمی‌شود. اگر این دستگاه قبلاً تأیید شده باشد، درخواست ورود شما برای تأیید به دستگاه مورد اعتمادتان می‌رود. روی دستگاه جدید، با پاسخ به سوال امنیتی خودتان یا کد فعال‌سازی وارد می‌شوید. سوال امنیتی فقط برای بالا بردن امنیت و امکان بازیابی حساب است.
        </Text>

        {!pendingLoginId && status !== 'security_answer' ? (
          <>
            <Text style={styles.hint}>شناسه حساب (شماره موبایل یا ایمیل) را وارد کنید.</Text>
            <TextInput
              style={styles.input}
              value={identifier}
              onChangeText={setIdentifier}
              placeholder="شناسه حساب"
              placeholderTextColor="rgba(255,255,255,0.45)"
              textAlign="right"
            />
            <Pressable style={[styles.btn, loading && styles.btnDisabled]} onPress={start} disabled={loading}>
              {loading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.btnText}>شروع ورود</Text>}
            </Pressable>
          </>
        ) : null}

        {status === 'security_answer' && !pendingLoginId ? (
          <View style={styles.waitCard}>
            <Text style={styles.waitTitle}>پاسخ به سوال امنیتی</Text>
            <Text style={styles.waitBody}>
              این سوال را خودتان هنگام ثبت‌نام انتخاب کرده‌اید. این کار فقط برای بالا بردن امنیت و امکان بازیابی حساب است. پاسخ را دقیقاً همان‌طور که هنگام ثبت‌نام وارد کردید بنویسید.
            </Text>
            <Text style={styles.question}>{securityQuestion || 'سوال امنیتی ثبت نشده است.'}</Text>
            <TextInput
              style={styles.input}
              value={securityAnswer}
              onChangeText={setSecurityAnswer}
              placeholder="پاسخ سوال امنیتی"
              placeholderTextColor="rgba(255,255,255,0.45)"
              textAlign="right"
              autoCapitalize="none"
            />
            <Pressable style={[styles.btn, loading && styles.btnDisabled]} onPress={submitSecurityAnswer} disabled={loading}>
              {loading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.btnText}>تأیید پاسخ و ادامه ورود</Text>}
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={reset} disabled={loading}>
              <Text style={styles.linkText}>تغییر شناسه حساب</Text>
            </Pressable>
          </View>
        ) : null}

        {pendingLoginId ? (
          <View style={styles.waitCard}>
            <Text style={styles.waitTitle}>
              {status === 'verified' ? 'ورود موفق بود' : isExpired ? 'مهلت تمام شد' : 'در انتظار تأیید دستگاه مورد اعتماد'}
            </Text>
            {isWaiting ? (
              <Text style={styles.waitBody}>
                درخواست ورود شما ثبت شد. آن را از یکی از دستگاه‌های مورد اعتماد خود تأیید کنید تا ورود به‌طور خودکار کامل شود.
              </Text>
            ) : null}
            {expiryMs && isWaiting ? (
              <Text style={styles.ttl}>زمان باقی‌مانده: {formatRemaining(Math.floor(Math.max(0, expiryMs - now) / 1000))}</Text>
            ) : null}
            {status === 'claiming' ? <ActivityIndicator color="#18D68C" style={styles.spinner} /> : null}
            {isWaiting ? (
              <Pressable style={styles.linkBtn} onPress={reset} disabled={loading}>
                <Text style={styles.linkText}>انصراف و شروع دوباره</Text>
              </Pressable>
            ) : null}
            {!isWaiting && status !== 'verified' ? (
              <Pressable style={[styles.btn, styles.btnSecondary]} onPress={reset}>
                <Text style={styles.btnText}>تلاش دوباره</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!!error ? <Text style={styles.err}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B1220' },
  content: { padding: 24, paddingBottom: 40 },
  backBtn: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: 4, paddingVertical: 6, marginBottom: 4 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', marginBottom: 12, textAlign: 'right' },
  hint: { color: '#9CA3AF', fontSize: 13, lineHeight: 21, marginBottom: 12, textAlign: 'right' },
  info: { color: '#CBD5E1', fontSize: 12, lineHeight: 21, marginBottom: 14, textAlign: 'right', backgroundColor: '#0F1B2D', borderRadius: 14, padding: 12 },
  question: { color: '#FDE68A', fontSize: 14, fontWeight: '700', lineHeight: 22, textAlign: 'right' },
  input: { backgroundColor: '#1F2937', color: '#fff', padding: 14, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#334155' },
  btn: { backgroundColor: '#18D68C', padding: 14, borderRadius: 12, alignItems: 'center', marginBottom: 12 },
  btnSecondary: { backgroundColor: '#2563EB' },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#04140E', fontWeight: '800', fontSize: 15 },
  waitCard: { backgroundColor: '#0F1B2D', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(140,200,255,0.25)', padding: 16, gap: 10, marginTop: 4 },
  waitTitle: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'right' },
  waitBody: { color: '#CBD5E1', fontSize: 13, lineHeight: 22, textAlign: 'right' },
  ttl: { color: '#FBBF24', fontSize: 13, fontWeight: '700', textAlign: 'right', writingDirection: 'ltr' },
  spinner: { marginTop: 4 },
  linkBtn: { alignItems: 'center', paddingVertical: 10 },
  linkText: { color: '#8CC8FF', fontWeight: '700', fontSize: 13 },
  err: { color: '#F87171', marginTop: 10, fontSize: 13, lineHeight: 21, textAlign: 'right' },
});
