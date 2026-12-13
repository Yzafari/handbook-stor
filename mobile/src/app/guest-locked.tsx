import React from 'react';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShieldAlert, Store } from 'lucide-react-native';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { NAVY, photos } from '../core/theme/gridhandUi';

/** Shown to a guest whose 7-day free window has ended. */
export default function GuestLockedScreen() {
  const router = useRouter();
  const { direction } = useAppSettings();
  const align = direction === 'rtl' ? 'right' : 'left';

  return (
    <View style={styles.root}>
      <LinearGradient colors={NAVY} style={StyleSheet.absoluteFill} />
      {photos.login ? <ImageBackground source={photos.login} resizeMode="cover" style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={['rgba(6,21,43,0.55)', 'rgba(6,21,43,0.96)']} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safe}>
        <View style={styles.card}>
          <View style={styles.icon}><ShieldAlert size={34} color="#04121F" /></View>
          <Text style={[styles.title, { textAlign: align }]}>دورهٔ مهمان تمام شد</Text>
          <Text style={[styles.body, { textAlign: align }]}>
            برای دسترسی کامل، لطفاً اشتراک تهیه کنید یا وارد شوید.
          </Text>
          <Text style={[styles.hint, { textAlign: align }]}>
            دسترسی ۷ روزهٔ مهمان به پایان رسیده است. بازار نرم‌افزار همیشه باز است.
          </Text>

          <Pressable style={styles.primary} onPress={() => router.replace('/login')}>
            <Text style={styles.primaryText}>ورود یا ثبت‌نام با شماره موبایل</Text>
          </Pressable>

          <Pressable style={styles.secondary} onPress={() => router.replace('/market')}>
            <Store size={17} color="#8CC8FF" />
            <Text style={styles.secondaryText}>رفتن به بازار نرم‌افزار</Text>
          </Pressable>

          <Pressable style={styles.link} onPress={() => router.replace('/')}>
            <Text style={styles.linkText}>بازگشت به خانه</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#06152B' },
  safe: { flex: 1, justifyContent: 'center', padding: 22 },
  card: { backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 22, padding: 22 },
  icon: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#FFC21A', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  body: { fontSize: 14, lineHeight: 23, color: 'rgba(255,255,255,0.85)', marginTop: 10 },
  hint: { fontSize: 12, lineHeight: 20, color: 'rgba(255,255,255,0.55)', marginTop: 8, marginBottom: 18 },
  primary: { backgroundColor: '#18D68C', borderRadius: 16, padding: 16, alignItems: 'center' },
  primaryText: { color: '#04140E', fontWeight: '800', fontSize: 15 },
  secondary: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, marginTop: 8 },
  secondaryText: { color: '#8CC8FF', fontWeight: '700' },
  link: { padding: 8, alignItems: 'center' },
  linkText: { color: 'rgba(255,255,255,0.6)', fontWeight: '600', fontSize: 12 },
});
