import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AlertTriangle } from 'lucide-react-native';
import { useAuth } from '../core/auth/AuthContext';
import { getUi } from '../core/theme/gridhandUi';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { AppScreen } from '../features/common/AppScreen';
import { SafetyServiceProvider } from '../features/safety/SafetyServiceProvider';
import { SafetyAccordion } from '../features/safety/components/SafetyAccordion';
import { SafetyInfoPanel } from '../features/safety/components/SafetyInfoPanel';
import { SendSafetyMessageTab } from '../features/safety/components/SendSafetyMessageTab';
import { VideoSafetySection } from '../features/safety/components/VideoSafetySection';
import { SAFETY_TITLES } from '../features/safety/safetyContent';

/** اولین مقدار پارامتر route، اگر به‌صورت آرایه آمده باشد. */
function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export default function SafetyScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ recordNo?: string; description?: string }>();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const owner = user?.id ?? 'guest';

  return (
    <AppScreen
      title={SAFETY_TITLES.screen}
      subtitle="فیلم‌ها، پیام همکاران و چک‌لیست پیش از عملیات"
      contentStyle={styles.page}
    >
      <SafetyServiceProvider owner={owner}>
        <View style={[styles.banner, { backgroundColor: ui.dangerSoft, flexDirection: rowDirection }]}>
          <AlertTriangle size={20} color={ui.danger} />
          <Text style={[styles.bannerText, { color: ui.danger, textAlign }]}>
            ایمنی بر سرعت اولویت دارد. در تردید، کار را متوقف کنید و با مسئول ایمنی هماهنگ کنید.
          </Text>
        </View>

        <VideoSafetySection />
        <SendSafetyMessageTab />

        <View style={styles.mainTab}>
          <SafetyAccordion
            title={SAFETY_TITLES.screen}
            subtitle="شماره رکورد، شرح عملیات، پنج قاعده، پیام ایمنی و چک‌لیست"
          >
            <SafetyInfoPanel
              owner={owner}
              initialRecordNo={firstParam(params.recordNo)}
              initialDescription={firstParam(params.description)}
            />
          </SafetyAccordion>
        </View>
      </SafetyServiceProvider>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  // بخش ویدیو در صفحه‌های عریض تا ۱۱۰۰ پیکسل باز می‌شود تا فهرست پخش کنار پلیر جا بگیرد.
  page: { width: '100%', maxWidth: 1100, alignSelf: 'center' },
  banner: { alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, width: '100%', maxWidth: 760, alignSelf: 'center' },
  bannerText: { flex: 1, fontSize: 11, lineHeight: 19 },
  mainTab: { marginTop: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
