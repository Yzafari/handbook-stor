import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ExternalLink, Link as LinkIcon, Search } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { readLocal, writeLocal } from '../features/common/localStore';
import {
  filterUsefulItems,
  resolveActiveCategoryId,
  tabMirrorStyle,
  usefulEmptyMessage,
} from '../features/useful-links/model';
import {
  listUsefulServices,
  listServiceCategories,
  trackServiceUse,
  type UsefulService,
  type ServiceCategory,
} from '../core/network/services';

const CACHE_AREA = 'useful-links-cache';
const CACHE_TTL_MS = 5 * 60 * 1000;

type CachedServices = { items: UsefulService[]; categories: ServiceCategory[]; savedAt: number };

export default function UsefulLinksScreen() {
  const { user } = useAuth();
  const { isDark, isRTL, textAlign, rowDirection, writingDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const insets = useSafeAreaInsets();
  const owner = user?.id ?? 'guest';

  const titleColor = isDark ? '#F8FAFC' : '#020617';
  const bodyColor = isDark ? '#E2E8F0' : '#0F172A';
  const secondaryColor = isDark ? '#CBD5E1' : '#334155';

  const [items, setItems] = useState<UsefulService[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);

  const seq = useRef(0);

  const load = useCallback(async () => {
    const current = ++seq.current;
    setLoading(true);
    setError('');
    const applyCache = (cached: CachedServices | null): boolean => {
      if (!cached || !Array.isArray(cached.items)) return false;
      setItems(cached.items);
      setCategories(Array.isArray(cached.categories) ? cached.categories : []);
      return true;
    };
    try {
      // Show fresh cache first for offline resilience, then always revalidate.
      const cached = await readLocal<CachedServices | null>(CACHE_AREA, owner, null);
      if (cached && Date.now() - cached.savedAt < CACHE_TTL_MS && applyCache(cached)) {
        setLoading(false);
      }
      const [svc, cats] = await Promise.all([listUsefulServices(), listServiceCategories()]);
      if (current !== seq.current) return;
      setItems(svc);
      setCategories(cats);
      await writeLocal(CACHE_AREA, owner, { items: svc, categories: cats, savedAt: Date.now() }).catch(() => {});
    } catch (e: any) {
      if (current !== seq.current) return;
      // Fall back to cache on network failure.
      const cached = await readLocal<CachedServices | null>(CACHE_AREA, owner, null);
      if (!applyCache(cached)) setError(e?.message || 'دریافت لینک‌های مفید ناموفق بود.');
    } finally {
      if (current === seq.current) setLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    void load();
  }, [load]);

  // The first category is derived during render, so the first render that has
  // data already has a selected tab and never shows a momentary empty state.
  const activeCategoryId = resolveActiveCategoryId(categories, selectedCategoryId);

  const visible = useMemo(
    () => filterUsefulItems(items, categories, selectedCategoryId, search),
    [items, categories, selectedCategoryId, search],
  );

  const selectTab = (catId: string) => {
    setSelectedCategoryId(catId);
    setSearch('');
  };

  const handleOpen = async (item: UsefulService) => {
    const target = item.url || item.endpoint;
    if (!item.isActive || !target) return;
    setOpeningId(item.id);
    void trackServiceUse(item.id);
    try {
      await Linking.openURL(target);
    } catch {
      // ignore
    } finally {
      setOpeningId(null);
    }
  };

  const header = (
    <View>
      <View style={[styles.search, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: '#CBD5E1' }]}>
        <Search size={17} color={secondaryColor} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="جستجو در لینک‌ها و خدمات..."
          placeholderTextColor="#475569"
          accessibilityLabel="جستجو در لینک‌ها و خدمات"
          style={[styles.searchInput, { color: bodyColor, textAlign, writingDirection }]}
          returnKeyType="search"
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.tabsScroll, tabMirrorStyle(isRTL)]}
        contentContainerStyle={styles.tabsWrapper}
        keyboardShouldPersistTaps="handled"
      >
        {categories.map((c) => {
          const active = activeCategoryId === c.key;
          return (
            <Pressable
              key={c.key}
              onPress={() => selectTab(c.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.tabBtn,
                tabMirrorStyle(isRTL),
                { backgroundColor: active ? '#10B981' : ui.surface, borderColor: active ? '#10B981' : '#CBD5E1' },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.tabText,
                  { color: active ? '#FFFFFF' : isDark ? '#E2E8F0' : '#1E293B', fontWeight: active ? '800' : '700' },
                ]}
              >
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const emptyState = loading && items.length === 0 ? (
    <View style={styles.loadingBox}>
      <ActivityIndicator color="#10B981" />
      <Text style={{ color: secondaryColor, fontSize: 12, marginTop: 8 }}>در حال دریافت لینک‌ها...</Text>
    </View>
  ) : error && items.length === 0 ? (
    <View style={styles.errorBox}>
      <Text style={{ color: '#B3261E', fontSize: 12 }}>{error}</Text>
      <Pressable onPress={() => void load()} style={{ marginTop: 10 }} accessibilityRole="button">
        <Text style={{ color: '#10B981', fontWeight: '800' }}>تلاش مجدد</Text>
      </Pressable>
    </View>
  ) : (
    <View style={[styles.emptyBox, { backgroundColor: ui.surface, borderColor: '#94A3B8' }]}>
      <LinkIcon size={30} color={ui.muted} />
      <Text style={{ color: secondaryColor, textAlign, marginTop: 8, fontSize: 13.5, fontWeight: '600', lineHeight: 22 }}>
        {usefulEmptyMessage(items.length, search)}
      </Text>
    </View>
  );

  const renderItem = ({ item }: { item: UsefulService }) => {
    const target = item.url || item.endpoint;
    const enabled = item.isActive && !!target;
    return (
      <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
        <Text style={[styles.title, { color: titleColor, textAlign }]} numberOfLines={2}>{item.title}</Text>
        <View style={[styles.cardBottom, { flexDirection: rowDirection }]}>
          <View style={[styles.statusBadge, { backgroundColor: item.isActive ? '#D1FAE5' : '#E5E7EB' }]}>
            <View style={[styles.statusDot, { backgroundColor: item.isActive ? '#059669' : '#9CA3AF' }]} />
            <Text style={{ color: item.isActive ? '#047857' : '#4B5563', fontSize: 12.5, fontWeight: '800' }}>
              {item.isActive ? 'فعال' : 'غیرفعال'}
            </Text>
          </View>
          <Pressable
            onPress={() => void handleOpen(item)}
            disabled={!enabled || openingId === item.id}
            accessibilityRole="button"
            accessibilityLabel={`اجرای ${item.title}`}
            style={[styles.openBtn, { opacity: enabled ? 1 : 0.4 }]}
          >
            {openingId === item.id ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <ExternalLink size={13} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800', marginStart: 6 }}>اجرا</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <AppScreen title="لینک‌های مفید" subtitle="دسترسی سریع به سامانه‌های دولتی، مهندسی، مالی، حقوقی، پستی، تحصیلی، خودرو و خدمات استعلام." scroll={false} edges={['top', 'left', 'right']}>
      <FlatList
        data={visible}
        keyExtractor={(it) => it.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  errorBox: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  search: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, height: 48 },
  searchInput: { flex: 1, fontSize: 14.5, fontWeight: '700', paddingVertical: 4 },
  tabsScroll: { marginTop: 12, flexGrow: 0 },
  tabsWrapper: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  tabBtn: { flexGrow: 0, flexShrink: 0, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  tabText: { fontSize: 13.5 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12, gap: 14 },
  title: { fontSize: 15.5, fontWeight: '800', lineHeight: 24 },
  cardBottom: { alignItems: 'center', justifyContent: 'space-between' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  openBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#6D28D9', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
  emptyBox: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed' },
});
