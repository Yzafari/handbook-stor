import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Slot, usePathname, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogOut, Store, CreditCard, User } from 'lucide-react-native';
import { useAuth } from '../../core/auth/AuthContext';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

const TABS: Array<{ key: 'marketplace' | 'subscription'; label: string; icon: typeof Store }> = [
  { key: 'marketplace', label: 'بازار تخصصی تجهیزات', icon: Store },
  { key: 'subscription', label: 'خرید اشتراک', icon: CreditCard },
];

/**
 * Navigation shell for EXPIRED_LIMITED users: only the equipment marketplace
 * and the subscription purchase screen stay open, plus profile/logout.
 */
export default function RestrictedLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { logout } = useAuth();
  const { isDark, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);

  const activeTab = pathname.includes('/restricted/subscription') ? 'subscription' : 'marketplace';

  return (
    <View style={[styles.root, { backgroundColor: ui.bg }]}>
      <SafeAreaView edges={['top']} style={[styles.header, { backgroundColor: ui.surface, borderBottomColor: ui.border, flexDirection: rowDirection }]}>
        <Text style={[styles.headerTitle, { color: ui.text }]}>هندبوک توزیع</Text>
        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => router.push('/profile' as Href)}
            style={[styles.headerBtn, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
            accessibilityRole="button"
            accessibilityLabel="پروفایل"
          >
            <User size={18} color={ui.accent} />
          </Pressable>
          <Pressable
            onPress={async () => {
              try { await logout(); } catch { /* local session is already cleared */ }
              router.replace('/login' as Href);
            }}
            style={[styles.headerBtn, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
            accessibilityRole="button"
            accessibilityLabel="خروج از حساب"
          >
            <LogOut size={18} color={ui.danger} />
          </Pressable>
        </View>
      </SafeAreaView>

      <View style={styles.content}>
        <Slot />
      </View>

      <SafeAreaView edges={['bottom']} style={[styles.tabBar, { backgroundColor: ui.surface, borderTopColor: ui.border, flexDirection: rowDirection }]}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          const Icon = tab.icon;
          return (
            <Pressable
              key={tab.key}
              onPress={() => router.replace(`/restricted/${tab.key}` as Href)}
              style={styles.tab}
              accessibilityRole="button"
              accessibilityLabel={tab.label}
            >
              <Icon size={22} color={active ? ui.accent : ui.muted} />
              <Text style={{ color: active ? ui.accent : ui.muted, fontSize: 12, fontWeight: '800', textAlign: 'center' }}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10, paddingTop: 8, borderBottomWidth: 1 },
  headerTitle: { fontSize: 17, fontWeight: '900' },
  headerActions: { alignItems: 'center', gap: 8 },
  headerBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1 },
  tabBar: { borderTopWidth: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10 },
});
