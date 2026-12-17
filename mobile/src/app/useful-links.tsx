import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ExternalLink, Link as LinkIcon, RefreshCw, Search, Star } from 'lucide-react-native';
import { useRouter } from 'expo-router';

import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { readLocal, writeLocal } from '../features/common/localStore';
import {
  listUsefulServices,
  listServiceCategories,
  trackServiceUse,
  type UsefulService,
  type ServiceCategory,
} from '../core/network/services';

const FAVORITES_AREA = 'useful-links-favorites';
const CACHE_AREA = 'useful-links-cache';
const CACHE_TTL_MS = 5 * 60 * 1000;

type CachedServices = { items: UsefulService[]; categories: ServiceCategory[]; savedAt: number };

export default function UsefulLinksScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const owner = user?.id ?? 'guest';

  const [items, setItems] = useState<UsefulService[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showFavorites, setShowFavorites] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const seq = useRef(0);

  const loadFavorites = useCallback(async () => {
    const stored = await readLocal<string[]>(FAVORITES_AREA, owner, []);
    setFavorites(Array.isArray(stored) ? stored : []);
  }, [owner]);

  const persistFavorites = useCallback(
    async (next: string[]) => {
      setFavorites(next);
      await writeLocal(FAVORITES_AREA, owner, next).catch(() => {});
    },
    [owner],
  );

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      const current = ++seq.current;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        // Cache-first for offline resilience, then always revalidate from server.
        if (mode === 'initial') {
          const cached = await readLocal<CachedServices | null>(CACHE_AREA, owner, null);
          if (cached && Array.isArray(cached.items) && Date.now() - cached.savedAt < CACHE_TTL_MS) {
            setItems(cached.items);
            setCategories(Array.isArray(cached.categories) ? cached.categories : []);
            setLoading(false);
          }
        }
        const [svc, cats] = await Promise.all([
          listUsefulServices({ category: category || undefined, search: search.trim() || undefined }),
          listServiceCategories(),
        ]);
        if (current !== seq.current) return;
        setItems(svc);
        setCategories(cats);
        await writeLocal(CACHE_AREA, owner, { items: svc, categories: cats, savedAt: Date.now() }).catch(() => {});
      } catch (e: any) {
        if (current !== seq.current) return;
        // Fall back to cache on network failure.
        const cached = await readLocal<CachedServices | null>(CACHE_AREA, owner, null);
        if (cached && Array.isArray(cached.items)) {
          setItems(cached.items);
          setCategories(Array.isArray(cached.categories) ? cached.categories : []);
          setError('');
        } else {
          setError(e?.message || 'دریافت لینک‌های مفید ناموفق بود.');
        }
      } finally {
        if (current === seq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [category, search, owner],
  );

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  useEffect(() => {
    void load('initial');
  }, [load]);

  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    void persistFavorites(next);
  };

  const visible = useMemo(() => {
    if (!showFavorites) return items;
    return items.filter((it) => favorites.includes(it.id));
  }, [items, showFavorites, favorites]);

  const grouped = useMemo(() => {
    const map = new Map<string, UsefulService[]>();
    for (const it of visible) {
      if (!map.has(it.category)) map.set(it.category, []);
      map.get(it.category)!.push(it);
    }
    return [...map.entries()];
  }, [visible]);

  const popular = useMemo(() => {
    return [...items].sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0)).slice(0, 6);
  }, [items]);

  const handleOpen = async (item: UsefulService) => {
    if (!item.isActive) return;
    const target = item.url || item.endpoint;
    if (!target) return;
    setOpeningId(item.id);
    try {
      trackServiceUse(item.id);
      const supported = await Linking.canOpenURL(target);
      if (!supported) {
        // Still attempt; some schemes (https) are always openable on device.
      }
      await Linking.openURL(target);
    } catch {
      // ignore
    } finally {
      setOpeningId(null);
    }
  };

  const categoryLabel = (key: string) => {
    const found = categories.find((c) => c.key === key);
    return found?.label || key;
  };

  const header = (
    <View>
      <View style={[styles.search, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}>
        <Search size={17} color={ui.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="جستجو در لینک‌ها و خدمات..."
          placeholderTextColor={ui.muted}
          style={[styles.searchInput, { color: ui.text, textAlign }]}
          returnKeyType="search"
        />
      </View>

      <View style={{ flexDirection: rowDirection, gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <Pressable
          onPress={() => setCategory('')}
          style={[styles.chip, { backgroundColor: category === '' ? ui.accent : ui.surface, borderColor: ui.border }]}
        >
          <Text style={{ color: category === '' ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>همه دسته‌ها</Text>
        </Pressable>
        {categories.map((c) => (
          <Pressable
            key={c.key}
            onPress={() => setCategory(c.key)}
            style={[styles.chip, { backgroundColor: category === c.key ? ui.accent : ui.surface, borderColor: ui.border }]}
          >
            <Text style={{ color: category === c.key ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: rowDirection, gap: 8, marginTop: 10 }}>
        <Pressable
          onPress={() => setShowFavorites((v) => !v)}
          style={[styles.chip, { backgroundColor: showFavorites ? '#F59E0B' : ui.surface, borderColor: ui.border }]}
        >
          <Star size={12} color={showFavorites ? '#FFFFFF' : ui.muted} />
          <Text style={{ color: showFavorites ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700', marginStart: 4 }}>علاقه‌مندی‌ها</Text>
        </Pressable>
        <Pressable onPress={() => void load('refresh')} hitSlop={8} style={[styles.chip, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <RefreshCw size={12} color={ui.blue} />
          <Text style={{ color: ui.blue, fontSize: 11, fontWeight: '700', marginStart: 4 }}>بروزرسانی</Text>
        </Pressable>
      </View>

      {popular.length > 0 && !search && !category && !showFavorites && (
        <View style={{ marginTop: 14 }}>
          <Text style={[styles.section, { color: ui.text, textAlign }]}>سرویس‌های پرکاربرد</Text>
          <View style={{ flexDirection: rowDirection, flexWrap: 'wrap', gap: 8 }}>
            {popular.map((it) => (
              <Pressable
                key={it.id}
                onPress={() => void handleOpen(it)}
                disabled={!it.isActive}
                style={[styles.popularChip, { backgroundColor: ui.surface, borderColor: ui.border, opacity: it.isActive ? 1 : 0.5 }]}
              >
                <LinkIcon size={12} color={ui.blue} />
                <Text style={{ color: ui.text, fontSize: 11, fontWeight: '700', marginStart: 4 }} numberOfLines={1}>{it.title}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );

  const empty = loading || error ? null : (
    <View style={styles.emptyBox}>
      <LinkIcon size={30} color={ui.muted} />
      <Text style={{ color: ui.muted, textAlign, marginTop: 8, fontSize: 12, lineHeight: 20 }}>
        {items.length === 0 ? 'هنوز لینکی روی سرور ثبت نشده است.' : 'موردی با این مشخصات پیدا نشد.'}
      </Text>
    </View>
  );

  const renderItem = ({ item }: { item: UsefulService }) => {
    const isFav = favorites.includes(item.id);
    const target = item.url || item.endpoint;
    return (
      <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border, opacity: item.isActive ? 1 : 0.6 }]}>
        <View style={{ flexDirection: rowDirection, alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: ui.text, textAlign }]} numberOfLines={2}>{item.title}</Text>
            {item.description ? (
              <Text style={[styles.desc, { color: ui.muted, textAlign }]} numberOfLines={2}>{item.description}</Text>
            ) : null}
          </View>
          <Pressable onPress={() => toggleFavorite(item.id)} hitSlop={8}>
            <Star size={18} color={isFav ? '#F59E0B' : ui.muted} fill={isFav ? '#F59E0B' : 'none'} />
          </Pressable>
        </View>
        <View style={{ flexDirection: rowDirection, alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 }}>
          <View style={[styles.statusBadge, { backgroundColor: item.isActive ? '#D1FAE5' : '#E5E7EB' }]}>
            <View style={[styles.statusDot, { backgroundColor: item.isActive ? '#10B981' : '#9CA3AF' }]} />
            <Text style={{ color: item.isActive ? '#065F46' : '#4B5563', fontSize: 10, fontWeight: '700' }}>
              {item.isActive ? 'فعال' : 'غیرفعال'}
            </Text>
          </View>
          <Pressable
            onPress={() => void handleOpen(item)}
            disabled={!item.isActive || !target || openingId === item.id}
            style={[styles.openBtn, { opacity: item.isActive && target ? 1 : 0.4 }]}
          >
            {openingId === item.id ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <ExternalLink size={13} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800', marginStart: 4 }}>اجرا</Text>
              </>
            )}
          </Pressable>
        </View>
        {item.kind === 'API' && item.endpoint ? (
          <Text style={[styles.endpoint, { textAlign: 'left' }]} numberOfLines={1}>{item.endpoint}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <AppScreen title="لینک‌های مفید" subtitle="دسترسی سریع به سامانه‌های دولتی، مهندسی، مالی، حقوقی، پستی، تحصیلی، خودرو و خدمات استعلام." scroll={false}>
      {loading && items.length === 0 ? (
        <View style={styles.loading}>
          <ActivityIndicator color={ui.accent} />
          <Text style={{ color: ui.muted, fontSize: 12, marginTop: 8 }}>در حال دریافت لینک‌ها...</Text>
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.errorBox}>
          <Text style={{ color: '#B3261E', fontSize: 12 }}>{error}</Text>
          <Pressable onPress={() => void load('refresh')} style={{ marginTop: 10 }}>
            <Text style={{ color: ui.accent, fontWeight: '800' }}>تلاش مجدد</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(it) => it.id}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshing={refreshing}
          onRefresh={() => void load('refresh')}
          showsVerticalScrollIndicator={false}
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  search: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  popularChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '48%' },
  section: { fontSize: 13, fontWeight: '800', marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 9 },
  title: { fontSize: 13, fontWeight: '800', lineHeight: 20 },
  desc: { fontSize: 12, lineHeight: 21, marginTop: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  openBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#7C3AED', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  endpoint: { fontSize: 10, color: '#9CA3AF', marginTop: 6 },
  emptyBox: { alignItems: 'center', paddingVertical: 28 },
});