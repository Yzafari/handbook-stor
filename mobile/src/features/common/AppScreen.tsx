import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useAppSettings } from '../../core/settings/AppSettingsContext';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi, type Ui } from '../../core/theme/gridhandUi';

type Props = {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: ViewStyle;
  /** Two steps larger text for the tools section pages. */
  largeText?: boolean;
  /** Which screen edges get safe-area padding. Default: all edges. */
  edges?: Edge[];
};

/**
 * Shared, direction-aware screen frame for the content modules. Keeping the
 * header/back-arrow logic in one place is what makes the layout consistent
 * across the app on RTL devices.
 */
export function AppScreen({ title, subtitle, children, scroll = true, contentStyle, largeText = false, edges }: Props) {
  const router = useRouter();
  const { t } = useAppSettings();
  const { isDark, isRTL, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const s = React.useMemo(() => createStyles(ui, textAlign, rowDirection), [ui, textAlign, rowDirection]);
  const BackIcon = isRTL ? ChevronRight : ChevronLeft;

  return (
    <SafeAreaView style={s.safe} edges={edges}>
      <View style={s.brandBar}>
        <View style={s.brandIcon}>
          <BookOpen size={20} color="#FFFFFF" />
        </View>
        <Text style={s.brandText} numberOfLines={1} adjustsFontSizeToFit>
          نرم افزار هندبوک توزیع
        </Text>
      </View>
      <View style={s.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={s.backBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
        >
          <BackIcon size={20} color={ui.text} />
        </Pressable>
        <View style={s.headerText}>
          <Text style={[s.title, largeText && { fontSize: 20 }]} numberOfLines={1}>{title}</Text>
          {!!subtitle && <Text style={[s.subtitle, largeText && { fontSize: 13, lineHeight: 20 }]} numberOfLines={4}>{subtitle}</Text>}
        </View>
      </View>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[s.body, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[s.body, { flex: 1 }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function SectionTitle({ children, ui, align }: { children: React.ReactNode; ui: Ui; align: 'left' | 'right' }) {
  return <Text style={{ color: ui.text, fontSize: 15, fontWeight: '800', marginTop: 18, marginBottom: 8, textAlign: align }}>{children}</Text>;
}

export function Card({ children, ui, style }: { children: React.ReactNode; ui: Ui; style?: ViewStyle }) {
  return (
    <View style={[{ backgroundColor: ui.surface, borderWidth: 1, borderColor: ui.border, borderRadius: 18, padding: 15, marginBottom: 10 }, style]}>
      {children}
    </View>
  );
}

const createStyles = (ui: Ui, align: 'left' | 'right', row: 'row' | 'row-reverse') => StyleSheet.create({
  safe: { flex: 1, backgroundColor: ui.bg },
  brandBar: { flexDirection: row, alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: isDarkColor(ui) ? '#60A5FA' : '#2563EB', backgroundColor: ui.surface },
  brandIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  brandText: { color: ui.text, fontSize: 22, fontWeight: '900', flexShrink: 1 },
  header: { flexDirection: row, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: ui.border },
  backBtn: { width: 40, height: 40, borderRadius: 13, backgroundColor: ui.surface, borderWidth: 1, borderColor: ui.border, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1 },
  title: { color: ui.text, fontSize: 18, fontWeight: '800', textAlign: align },
  subtitle: { color: ui.text, fontSize: 14, fontWeight: '600', lineHeight: 22, marginTop: 3, textAlign: align },
  body: { padding: 16, paddingBottom: 24 },
});

function isDarkColor(ui: Ui) {
  const bg = String(ui.bg).toLowerCase();
  return bg === '#121212' || bg.startsWith('#0') || bg.startsWith('#1');
}
