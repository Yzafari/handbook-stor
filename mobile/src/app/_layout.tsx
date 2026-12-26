import React from 'react';
import {
  I18nManager,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ErrorBoundary } from '../core/components/ErrorBoundary';
import { AuthProvider } from '../core/auth/AuthContext';
import { GuestAccessProvider } from '../core/guest/GuestAccessContext';
import { SubscriptionStatusProvider } from '../features/subscription/SubscriptionStatusContext';
import { GuestGuard } from '../core/guest/GuestGuard';
import { AppSettingsProvider, useAppSettings } from '../core/settings/AppSettingsContext';
import { ThemeProvider } from '../core/theme/ThemeContext';
import { getApiBaseUrl } from '../core/network/api';
import PushBootstrap from '../core/push/PushBootstrap';
import '../../global.css';

/**
 * The app chooses its own reading direction from the language setting
 * (`direction` in AppSettingsContext). A Persian phone whose OS locale is
 * Arabic/Persian makes React Native mirror every `row` layout automatically,
 * which then fights the explicit `row-reverse` styles used for RTL and leaves
 * elements such as the home logo on the wrong side. Turning the automatic
 * mirroring off gives one predictable LTR layout base that our own direction
 * styles control everywhere.
 *
 * `allowRTL(false)` only takes effect on the next launch of the installed app,
 * so a fresh install would still mirror everything on its first run. The root
 * view therefore also pins Yoga's own direction to LTR, which is applied
 * immediately and makes the first launch behave like every later one.
 */
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

/**
 * A build without `EXPO_PUBLIC_API_URL` can reach no server. Check it once at
 * startup and show a readable Persian message, so the user never sees a blank
 * screen or an "undefined is not an object" crash.
 */
const configError: string | null = (() => {
  try {
    getApiBaseUrl();
    return null;
  } catch (error: any) {
    return error?.message ?? 'خطا: آدرس سرور در تنظیمات محیطی یافت نشد.';
  }
})();

function ConfigErrorScreen({ message }: { message: string }) {
  return (
    <View style={styles.configError}>
      <Text style={styles.configErrorTitle}>تنظیمات سرور ناقص است</Text>
      <Text style={styles.configErrorBody}>{message}</Text>
      <Text style={styles.configErrorHint}>
        فایل mobile/.env را از mobile/.env.example بسازید و مقدار
        {'\n'}EXPO_PUBLIC_API_URL را روی آدرس عمومی سرور بگذارید. سپس برنامه را دوباره بسازید.
      </Text>
    </View>
  );
}

function AppNavigator() {
  const { isDark } = useAppSettings();

  // The LTR base is enforced here, in Yoga, rather than left to I18nManager:
  // each screen applies the language direction through explicit
  // `row-reverse`/`textAlign` styles, so letting the platform mirror rows
  // would flip them a second time.
  return (
    <View style={styles.root}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
            <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <Stack
          id="root"
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: isDark ? '#121212' : '#F5F7F8' },
          }}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

export default function RootLayout() {
  if (configError) return <ConfigErrorScreen message={configError} />;

  return (
    <AppSettingsProvider>
      <ThemeProvider>
        <AuthProvider>
          <SubscriptionStatusProvider>
            <GuestAccessProvider>
              <ErrorBoundary>
                <GuestGuard>
                  <PushBootstrap />
                  <AppNavigator />
                </GuestGuard>
              </ErrorBoundary>
            </GuestAccessProvider>
          </SubscriptionStatusProvider>
        </AuthProvider>
      </ThemeProvider>
    </AppSettingsProvider>
  );
}

const styles = StyleSheet.create({
  // `direction` is a Yoga-only style; react-native-web rejects it.
  root: { flex: 1, ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }) },
  configError: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F5F7F8',
    gap: 12,
  },
  configErrorTitle: { fontSize: 18, fontWeight: '700', color: '#1F2A44', textAlign: 'center' },
  configErrorBody: { fontSize: 14, lineHeight: 22, color: '#444', textAlign: 'center' },
  configErrorHint: { fontSize: 13, lineHeight: 21, color: '#666', textAlign: 'center' },
});
