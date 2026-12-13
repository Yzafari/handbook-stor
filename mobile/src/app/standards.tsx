import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronDown, ChevronUp, Download, FileText, RefreshCw, Search } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { getCachedSearchPage, searchDocuments } from '../core/search/search';
import type { SearchDocument } from '../core/search/search';
import { getStandards, type StandardFile } from '../core/network/standards';
import { openStandardPdf } from '../features/knowledge/services/standardsPdf.service';

const CATEGORIES = ['همه', 'توانیر', 'ایمنی', 'تجهیزات', 'طراحی'] as const;

// Same normalization the server applies when indexing and searching.
const norm = (value: string) =>
  String(value || '')
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u200c/g, ' ')
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export default function StandardsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const userId = user?.id ?? 'guest';

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('همه');

  const [items, setItems] = useState<StandardFile[]>([]);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [filesError, setFilesError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');

  const [remote, setRemote] = useState<SearchDocument[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const requestRef = useRef<AbortController | null>(null);
  const searching = query.trim().length >= 2;

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    setFilesError('');
    try {
      const list = await getStandards();
      setItems(list.items);
      setStorageConfigured(list.storageConfigured);
    } catch {
      setFilesError('دریافت فهرست استانداردها از سرور ناموفق بود. اتصال اینترنت را بررسی کنید.');
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleOpen = async (item: StandardFile) => {
    setBusyId(item.id);
    setDownloadError('');
    try {
      await openStandardPdf(item);
    } catch (e: any) {
      setDownloadError(e?.message || 'دانلود فایل ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  const runSearch = useCallback(async (value: string) => {
    const q = value.trim();
    const current = ++sequence.current;
    requestRef.current?.abort();
    if (q.length < 2) {
      setRemote([]); setCursor(null); setHasMore(false);
      setError(''); setOffline(false); setLoading(false);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true); setError('');
    const cached = await getCachedSearchPage(userId, q, null, {}).catch(() => null);
    if (current !== sequence.current) return;
    if (cached) {
      setRemote(cached.page.items); setCursor(cached.page.nextCursor);
      setHasMore(cached.page.hasMore); setOffline(cached.stale);
    }
    try {
      const page = await searchDocuments(userId, q, null, {}, controller.signal);
      if (current !== sequence.current) return;
      setRemote(page.items); setCursor(page.nextCursor); setHasMore(page.hasMore); setOffline(false);
    } catch (e: any) {
      if (e?.code !== 'ERR_CANCELED' && current === sequence.current) {
        if (cached) setOffline(true);
        else { setRemote([]); setError(t('searchUnavailable')); }
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    const timer = setTimeout(() => { void runSearch(query); }, 400);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const loadMore = async () => {
    if (!hasMore || !cursor || loadingMore || !searching) return;
    setLoadingMore(true);
    try {
      const page = await searchDocuments(userId, query.trim(), cursor, {});
      setRemote(prev => [...prev, ...page.items.filter(item => !prev.some(old => old.id === item.id))]);
      setCursor(page.nextCursor); setHasMore(page.hasMore); setOffline(false);
    } catch { setOffline(true); }
    finally { setLoadingMore(false); }
  };

  const nq = norm(query);
  const visibleItems = useMemo(() => items.filter(item => {
    const inCategory = category === 'همه' || item.category === category;
    const matches = !nq || [item.title, item.code, item.summary, item.category]
      .some(value => norm(value).includes(nq));
    return inCategory && matches;
  }), [items, nq, category]);

  return (
    <AppScreen title="استانداردها و دستورالعمل‌ها" subtitle="دانلود فایل‌های PDF و جستجو در دیتاسنتر">
      <View style={[styles.search, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}>
        <Search size={17} color={ui.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="جستجوی استاندارد، شماره یا موضوع..."
          placeholderTextColor={ui.muted}
          style={[styles.searchInput, { color: ui.text, textAlign }]}
          returnKeyType="search"
        />
      </View>

      <View style={styles.chips}>
        {CATEGORIES.map(item => {
          const active = item === category;
          return (
            <Pressable key={item} onPress={() => setCategory(item)}
              style={[styles.chip, { backgroundColor: active ? ui.accentSoft : ui.surface, borderColor: active ? ui.accent : ui.border }]}>
              <Text style={{ color: active ? ui.accent : ui.muted, fontSize: 11, fontWeight: '700' }}>{item}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.sectionRow, { flexDirection: rowDirection }]}>
        <Text style={[styles.section, { color: ui.text, textAlign }]}>فایل‌های استاندارد</Text>
        <Pressable onPress={() => void loadFiles()} hitSlop={8}
          style={[styles.refresh, { flexDirection: rowDirection }]} disabled={loadingFiles}>
          <RefreshCw size={13} color={ui.blue} />
          <Text style={{ color: ui.blue, fontSize: 11, fontWeight: '700' }}>بروزرسانی</Text>
        </Pressable>
      </View>

      {loadingFiles && <ActivityIndicator style={{ marginVertical: 16 }} color={ui.accent} />}
      {!!filesError && <Text style={[styles.error, { textAlign }]}>{filesError}</Text>}
      {!loadingFiles && !filesError && !storageConfigured && (
        <Text style={[styles.note, { textAlign }]}>
          لینک فضای ذخیره‌سازی هنوز روی سرور تنظیم نشده است. فهرست نمایش داده می‌شود ولی دانلود پس از تنظیم لینک فعال می‌شود.
        </Text>
      )}
      {!!downloadError && <Text style={[styles.error, { textAlign }]}>{downloadError}</Text>}
      {!loadingFiles && !filesError && visibleItems.length === 0 && (
        <Text style={{ color: ui.muted, textAlign, marginVertical: 12 }}>موردی با این مشخصات پیدا نشد.</Text>
      )}

      {visibleItems.map(item => {
        const open = openId === item.id;
        const busy = busyId === item.id;
        return (
          <Pressable key={item.id} onPress={() => setOpenId(open ? null : item.id)}
            style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
            <View style={[styles.cardHead, { flexDirection: rowDirection }]}>
              <View style={[styles.icon, { backgroundColor: ui.surfaceAlt }]}><FileText size={17} color={ui.blue} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.code, { color: ui.blue, textAlign }]}>{item.code}</Text>
                <Text style={[styles.title, { color: ui.text, textAlign }]}>{item.title}</Text>
              </View>
              {open ? <ChevronUp size={17} color={ui.muted} /> : <ChevronDown size={17} color={ui.muted} />}
            </View>

            {open && (
              <View style={[styles.body, { borderTopColor: ui.border }]}>
                <Text style={[styles.summary, { color: ui.muted, textAlign }]}>{item.summary}</Text>
                <Text style={[styles.category, { color: ui.muted, textAlign }]}>دسته: {item.category}</Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleOpen(item)}
              disabled={busy || !item.available}
              accessibilityRole="button"
              accessibilityLabel={`دانلود ${item.title}`}
              style={[styles.download, {
                flexDirection: rowDirection,
                backgroundColor: item.available ? ui.accent : ui.surfaceAlt,
                borderColor: item.available ? ui.accent : ui.border,
                opacity: busy ? 0.7 : 1,
              }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={item.available ? '#04140E' : ui.muted} />
              ) : (
                <Download size={15} color={item.available ? '#04140E' : ui.muted} />
              )}
              <Text style={{ color: item.available ? '#04140E' : ui.muted, fontSize: 12, fontWeight: '800' }}>
                {busy ? 'در حال دانلود...' : item.available ? 'دانلود PDF' : 'لینک دانلود تنظیم نشده'}
              </Text>
            </Pressable>
          </Pressable>
        );
      })}

      {searching && (
        <View style={{ marginTop: 16 }}>
          <Text style={[styles.section, { color: ui.text, textAlign }]}>فایل‌های دیتاسنتر</Text>
          {offline && <Text style={[styles.note, { textAlign }]}>{t('searchOffline')}</Text>}
          {!!error && <Text style={[styles.error, { textAlign }]}>{error}</Text>}
          {loading && !remote.length && <ActivityIndicator style={{ marginVertical: 16 }} color={ui.accent} />}
          {!loading && !error && remote.length === 0 && (
            <Text style={{ color: ui.muted, textAlign, marginVertical: 8 }}>{t('noResults')}</Text>
          )}
          {remote.map(doc => (
            <Pressable key={doc.id}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: doc.id, page: doc.pageNumber ? String(doc.pageNumber) : undefined } })}
              style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
              <Text style={[styles.title, { color: ui.text, textAlign }]} numberOfLines={2}>{doc.title}</Text>
              {!!doc.pageNumber && <Text style={[styles.code, { color: ui.blue, textAlign }]}>صفحه {doc.pageNumber}</Text>}
              {!!doc.snippets?.[0] && (
                <Text style={[styles.summary, { color: ui.muted, textAlign }]} numberOfLines={3}>{doc.snippets[0]}</Text>
              )}
            </Pressable>
          ))}
          {hasMore && (
            <Pressable onPress={loadMore} style={styles.more} disabled={loadingMore}>
              {loadingMore ? <ActivityIndicator color={ui.accent} /> : <Text style={{ color: ui.blue, fontWeight: '700' }}>نمایش بیشتر</Text>}
            </Pressable>
          )}
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  search: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 4 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7, marginVertical: 12 },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  sectionRow: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  section: { fontSize: 13, fontWeight: '800' },
  refresh: { alignItems: 'center', gap: 5 },
  note: { color: '#A15B00', fontSize: 12, marginBottom: 8, lineHeight: 19 },
  error: { color: '#B3261E', marginBottom: 8, fontSize: 12 },
  more: { alignItems: 'center', padding: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 9 },
  cardHead: { alignItems: 'center', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  code: { fontSize: 10, fontWeight: '800' },
  title: { fontSize: 13, fontWeight: '800', marginTop: 3, lineHeight: 20 },
  body: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 10, paddingTop: 10, gap: 6 },
  summary: { fontSize: 12, lineHeight: 21 },
  category: { fontSize: 10, fontWeight: '700' },
  download: { alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderRadius: 11, paddingVertical: 10, marginTop: 11 },
});
