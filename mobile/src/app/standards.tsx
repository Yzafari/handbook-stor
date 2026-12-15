import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Download, FileText, RefreshCw, Search } from 'lucide-react-native';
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

const ONLINE_SEARCH_OFF = 'جستجوی آنلاین در حال حاضر فعال نیست';

const isSearchUnavailable = (e: any) => {
  const status = e?.response?.status ?? e?.status;
  return status === 503 || e?.code === 'SEARCH_UNAVAILABLE';
};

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

function formatSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StandardsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const userId = user?.id ?? 'guest';

  const [query, setQuery] = useState('');
  const [items, setItems] = useState<StandardFile[]>([]);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filesError, setFilesError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');

  const [remote, setRemote] = useState<SearchDocument[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [searchDisabled, setSearchDisabled] = useState(false);
  const searchDisabledRef = useRef(false);
  const sequence = useRef(0);
  const requestRef = useRef<AbortController | null>(null);
  const searching = query.trim().length >= 2;

  const loadFiles = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else setLoadingFiles(true);
    setFilesError('');
    try {
      const list = await getStandards();
      setItems(list.items);
      setStorageConfigured(list.storageConfigured);
    } catch {
      setFilesError('دریافت فهرست استانداردها از سرور ناموفق بود. اتصال اینترنت را بررسی کنید.');
    } finally {
      setLoadingFiles(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleOpen = async (item: StandardFile) => {
    if (busyId) return;
    setBusyId(item.id);
    setDownloadError('');
    const started = Date.now();
    try {
      await openStandardPdf(item);
      if (Platform.OS === 'web') {
        const remaining = 250 - (Date.now() - started);
        if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      }
    } catch (e: any) {
      setDownloadError(e?.message || 'دانلود فایل ناموفق بود.');
    } finally {
      setBusyId(null);
    }
  };

  const disableOnlineSearch = () => {
    searchDisabledRef.current = true;
    setSearchDisabled(true);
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
    if (searchDisabledRef.current) {
      if (!cached) { setRemote([]); setCursor(null); setHasMore(false); }
      setError('');
      if (current === sequence.current) setLoading(false);
      return;
    }
    try {
      const page = await searchDocuments(userId, q, null, {}, controller.signal);
      if (current !== sequence.current) return;
      if (page.searchEnabled === false) {
        disableOnlineSearch();
        if (!cached) { setRemote([]); setCursor(null); setHasMore(false); }
        else setOffline(true);
        setError('');
        return;
      }
      setRemote(page.items); setCursor(page.nextCursor); setHasMore(page.hasMore); setOffline(false);
    } catch (e: any) {
      if (e?.code === 'ERR_CANCELED' || current !== sequence.current) return;
      if (isSearchUnavailable(e)) {
        disableOnlineSearch();
        setError('');
        if (cached) setOffline(true);
        else { setRemote([]); setCursor(null); setHasMore(false); }
      } else if (cached) setOffline(true);
      else { setRemote([]); setError(t('searchUnavailable')); }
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
    if (!hasMore || !cursor || loadingMore || !searching || searchDisabledRef.current) return;
    setLoadingMore(true);
    try {
      const page = await searchDocuments(userId, query.trim(), cursor, {});
      if (page.searchEnabled === false) { disableOnlineSearch(); setHasMore(false); return; }
      setRemote(prev => [...prev, ...page.items.filter(item => !prev.some(old => old.id === item.id))]);
      setCursor(page.nextCursor); setHasMore(page.hasMore); setOffline(false);
    } catch (e: any) {
      if (isSearchUnavailable(e)) { disableOnlineSearch(); setHasMore(false); }
      else setOffline(true);
    }
    finally { setLoadingMore(false); }
  };

  const nq = norm(query);
  const visibleItems = useMemo(
    () => items.filter(item => !nq || norm(item.fileName).includes(nq)),
    [items, nq]
  );

  const header = (
    <View>
      <View style={[styles.search, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}>
        <Search size={17} color={ui.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="جستجوی نام فایل استاندارد..."
          placeholderTextColor={ui.muted}
          style={[styles.searchInput, { color: ui.text, textAlign }]}
          returnKeyType="search"
        />
      </View>

      <View style={[styles.sectionRow, { flexDirection: rowDirection, marginTop: 12 }]}>
        <Text style={[styles.section, { color: ui.text, textAlign }]}>فایل‌های استاندارد</Text>
        <Pressable onPress={() => void loadFiles('refresh')} hitSlop={8}
          style={[styles.refresh, { flexDirection: rowDirection }]} disabled={loadingFiles || refreshing}>
          <RefreshCw size={13} color={ui.blue} />
          <Text style={{ color: ui.blue, fontSize: 11, fontWeight: '700' }}>بروزرسانی</Text>
        </Pressable>
      </View>

      {loadingFiles && <ActivityIndicator style={{ marginVertical: 16 }} color={ui.accent} />}
      {!!filesError && <Text style={[styles.error, { textAlign }]}>{filesError}</Text>}
      {!loadingFiles && !filesError && !storageConfigured && (
        <Text style={[styles.note, { textAlign }]}>
          لینک فضای ذخیره‌سازی هنوز روی سرور تنظیم نشده است.
        </Text>
      )}
      {!!downloadError && <Text style={[styles.error, { textAlign }]}>{downloadError}</Text>}
    </View>
  );

  const empty = loadingFiles || filesError ? null : (
    <View style={styles.emptyBox}>
      <FileText size={30} color={ui.muted} />
      <Text style={{ color: ui.muted, textAlign, marginTop: 8, fontSize: 12, lineHeight: 20 }}>
        {items.length === 0
          ? 'هنوز فایلی روی سرور ثبت نشده است.'
          : 'موردی با این مشخصات پیدا نشد.'}
      </Text>
    </View>
  );

  const footer = searching ? (
    <View style={{ marginTop: 18 }}>
      <Text style={[styles.section, { color: ui.text, textAlign }]}>فایل‌های دیتاسنتر</Text>
      {offline && <Text style={[styles.note, { textAlign }]}>{t('searchOffline')}</Text>}
      {searchDisabled && <Text style={[styles.note, { textAlign }]}>{ONLINE_SEARCH_OFF}</Text>}
      {!!error && !searchDisabled && <Text style={[styles.error, { textAlign }]}>{error}</Text>}
      {loading && !remote.length && <ActivityIndicator style={{ marginVertical: 16 }} color={ui.accent} />}
      {!loading && !error && !searchDisabled && remote.length === 0 && (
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
  ) : null;

  const renderItem = ({ item }: { item: StandardFile }) => {
    const busy = busyId === item.id;
    const disabled = busy || !item.available;
    return (
      <Pressable
        onPress={() => void handleOpen(item)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`دانلود ${item.fileName}`}
        accessibilityState={{ disabled, busy }}
        style={[styles.card, {
          backgroundColor: ui.surface,
          borderColor: ui.border,
          opacity: !item.available ? 0.65 : 1,
        }]}
      >
        <View style={[styles.cardHead, { flexDirection: rowDirection }]}>
          <View style={[styles.icon, { backgroundColor: ui.surfaceAlt }]}>
            <FileText size={17} color={ui.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: ui.text, textAlign }]} numberOfLines={2}>{item.fileName}</Text>
            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <Text style={[styles.code, { color: ui.muted }]}>{formatSize(item.size)}</Text>
              <Text style={styles.pdfBadge}>PDF</Text>
            </View>
          </View>
          {busy ? (
            <ActivityIndicator size="small" color={ui.accent} />
          ) : (
            <Download size={17} color={item.available ? ui.blue : ui.muted} />
          )}
        </View>
        {busy && (
          <Text style={[styles.downloading, { textAlign }]}>در حال دانلود...</Text>
        )}
        {!item.available && (
          <Text style={[styles.downloading, { color: ui.muted, textAlign }]}>لینک دانلود تنظیم نشده</Text>
        )}
      </Pressable>
    );
  };

  return (
    <AppScreen title="استانداردها و دستورالعمل‌ها" subtitle="دانلود فایل‌های PDF و جستجو در دیتاسنتر" scroll={false}>
      <FlatList
        data={visibleItems}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={() => void loadFiles('refresh')}
        initialNumToRender={10}
        windowSize={9}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: 16, paddingBottom: 40 },
  search: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 4 },
  sectionRow: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  section: { fontSize: 13, fontWeight: '800' },
  refresh: { alignItems: 'center', gap: 5 },
  note: { color: '#A15B00', fontSize: 12, marginBottom: 8, lineHeight: 19 },
  error: { color: '#B3261E', marginBottom: 8, fontSize: 12 },
  more: { alignItems: 'center', padding: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 9 },
  cardHead: { alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, fontWeight: '800', lineHeight: 20 },
  metaRow: { alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 7 },
  code: { fontSize: 10, fontWeight: '700' },
  pdfBadge: { fontSize: 9, fontWeight: '800', color: '#FFFFFF', backgroundColor: '#D92D20', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 1 },
  summary: { fontSize: 12, lineHeight: 21, marginTop: 9 },
  downloading: { fontSize: 11, fontWeight: '700', color: '#0B5C4A', marginTop: 8 },
  emptyBox: { alignItems: 'center', paddingVertical: 28 },
});