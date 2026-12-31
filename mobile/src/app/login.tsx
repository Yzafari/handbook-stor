import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, ImageBackground, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Zap } from 'lucide-react-native';
import { useAuth } from '../core/auth/AuthContext';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { apiErrorMessage } from '../core/network/errors';
import { NAVY, photos } from '../core/theme/gridhandUi';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const { t, direction } = useAppSettings();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const align = direction === 'rtl' ? 'right' : 'left';

  // The login screen is the app root when signed out: hardware Back exits the app.
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const submit = async () => {
    const normalizedPhone = phone.replace(/[\s-]/g, '');
    if (!normalizedPhone || !password) { setError(t('requiredFields')); return; }
    if (!/^(?:\+98|0098|0)?9\d{9}$/.test(normalizedPhone)) { setError(t('invalidPhone')); return; }
    setLoading(true); setError('');
    try { await login(normalizedPhone, password); router.replace('/'); }
    catch (e: any) { setError(apiErrorMessage(e, t('loginError'))); }
    finally { setLoading(false); }
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={NAVY} style={StyleSheet.absoluteFill} />
      {photos.login ? <ImageBackground source={photos.login} resizeMode="cover" style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={['rgba(6,21,43,0.35)', 'rgba(6,21,43,0.92)']} locations={[0.1, 0.65]} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safe}>
                {/* Android keyboard avoidance is handled by the root navigator.
            This local wrapper handles the iOS keyboard and keeps the form scrollable. */}
                <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.logo}><Zap size={34} color="#04121F" fill="#04121F" /></View>
            <Text style={styles.title}>{t('loginTitle')}</Text>
            <Text style={styles.subtitle}>{t('loginSubtitle')}</Text>
            <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder={t('phoneNumber')} placeholderTextColor="rgba(255,255,255,0.55)" keyboardType="phone-pad" textAlign={align} />
            <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder={t('password')} placeholderTextColor="rgba(255,255,255,0.55)" secureTextEntry textAlign={align} />
            {!!error && <Text style={[styles.error, { textAlign: align }]}>{error}</Text>}
            <Pressable style={[styles.primary, loading && styles.disabled]} onPress={submit} disabled={loading}>
              {loading ? <ActivityIndicator color="#04140E" /> : <Text style={styles.primaryText}>{t('login')}</Text>}
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => router.push('/passwordless-login' as any)}>
              <Text style={styles.secondaryText}>ورود بدون رمز</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => router.push('/recovery' as any)}>
              <Text style={styles.secondaryText}>بازیابی دستگاه</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => router.replace('/signup')}>
              <Text style={styles.secondaryText}>حساب ندارید؟ ثبت‌نام کنید</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#06152B' },
  safe: { flex: 1 },
  container: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'flex-end', padding: 24, paddingBottom: 36 },
  logo: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#FFC21A', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { fontSize: 26, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
  subtitle: { fontSize: 14, color: 'rgba(255,255,255,0.75)', textAlign: 'center', lineHeight: 23, marginTop: 8, marginBottom: 26 },
  input: { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, marginBottom: 12, color: '#FFFFFF' },
  error: { color: '#FFB4AB', marginBottom: 12 },
  primary: { backgroundColor: '#18D68C', borderRadius: 16, padding: 16, alignItems: 'center', marginTop: 4 },
  disabled: { opacity: 0.6 },
  primaryText: { color: '#04140E', fontWeight: '800', fontSize: 16 },
  secondary: { padding: 12, alignItems: 'center' },
  secondaryText: { color: '#8CC8FF', fontWeight: '700' },
  guestText: { color: 'rgba(255,255,255,0.7)', fontWeight: '600' },
});
