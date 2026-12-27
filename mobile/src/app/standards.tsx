import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, Download, FileText, RefreshCw, Search, Trash2 } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { getCachedSearchPage, searchDocuments } from '../core/search/search';
import type { SearchDocument } from '../core/search/search';
import { getStandards, type StandardFile } from '../core/network/standards';
import { openStandardPdf } from '../features/knowledge/services/standardsPdf.service';
import {
  OFFLINE_NOTICE,
  clearPdfCache,
  getPdfCacheSize,
  listCachedPdfIds,
  removeCachedPdf,
} from '../core/offline/pdfCache';
import { readSetting, writeSetting } from '../core/database/settings';
import { debugCorruptDatabase } from '../core/database';

const ONLINE_SEARCH_OFF = 'جستجوی آنلاین در حال حاضر فعال نیست';
const STANDARDS_LIST_KEY = 'standards.list.v1';

type StoredStandardsList = { items: StandardFile[]; storageConfigured: boolean };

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

function formatCacheSize(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function displayFileName(name: string): string {
  return String(name || '').replace(/\.pdf$/i, '');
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
  const [offlineFiles, setOfflineFiles] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [downloadError, setDownloadError] = useState('');
  const [notice, setNotice] = useState('');
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [cacheSize, setCacheSize] = useState(0);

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

  const refreshCacheState = useCallback(async () => {
    const [ids, size] = await Promise.all([
      listCachedPdfIds(userId).catch(() => new Set<string>()),
      getPdfCacheSize(userId).catch(() => 0),
    ]);
    setCachedIds(ids);
    setCacheSize(size);
  }, [userId]);

  const loadFiles = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    if (mode === 'refresh') setRefreshing(true);
    else setLoadingFiles(true);
    setFilesError('');
    try {
      const list = await getStandards();
      setItems(list.items);
      setStorageConfigured(list.storageConfigured);
      setOfflineFiles(false);
      await writeSetting<StoredStandardsList>(STANDARDS_LIST_KEY, { items: list.items, storageConfigured: list.storageConfigured }).catch(() => {});
      // Drop cached copies of files that were removed from the server list.
      const serverIds = new Set(list.items.map(entry => entry.id));
      const cached = await listCachedPdfIds(userId).catch(() => new Set<string>());
      for (const cachedId of cached) {
        if (cachedId.startsWith('standards/') && !serverIds.has(cachedId)) {
          await removeCachedPdf(userId, cachedId).catch(() => {});
        }
      }
      await refreshCacheState();
    } catch {
      const stored = await readSetting<StoredStandardsList | null>(STANDARDS_LIST_KEY, null).catch(() => null);
      if (stored && Array.isArray(stored.items) && stored.items.length > 0) {
        setItems(stored.items);
        setStorageConfigured(stored.storageConfigured !== false);
        setOfflineFiles(true);
        setFilesError('');
      } else {
        setFilesError('دریافت فهرست استانداردها از سرور ناموفق بود. اتصال اینترنت را بررسی کنید.');
      }
    } finally {
      setLoadingFiles(false);
      setRefreshing(false);
    }
  }, [userId, refreshCacheState]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    void refreshCacheState();
  }, [refreshCacheState]);

  useFocusEffect(
    useCallback(() => {
      void refreshCacheState();
    }, [refreshCacheState]),
  );

  const handleOpen = async (item: StandardFile) => {
    if (busyId) return;
    if (!item.available) return;
    setBusyId(item.id);
    setProgress(0);
    setDownloadError('');
    setNotice('');
    const started = Date.now();
    try {
      const result = await openStandardPdf(item, userId, { onProgress: setProgress });
      if (result.offlineUsed) setNotice(OFFLINE_NOTICE);
      else if (result.staleError) setDownloadError(result.staleError);
      if (!result.offlineUsed) setOfflineFiles(false);
      if (Platform.OS === 'web') {
        const remaining = 250 - (Date.now() - started);
        if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      }
    } catch (e: any) {
      setDownloadError(e?.message || 'دانلود فایل ناموفق بود.');
    } finally {
      setBusyId(null);
      setProgress(0);
      await refreshCacheState();
    }
  };

  const handleRemoveFromCache = (item: StandardFile) => {
    Alert.alert(
      'حذف از کش',
      `فایل «${displayFileName(item.fileName)}» از حافظه‌ی گوشی حذف شود؟`,
      [
        { text: 'انصراف', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: async () => {
            await removeCachedPdf(userId, item.id).catch(() => {});
            await refreshCacheState();
          },
        },
      ],
    );
  };

  const handleCorruptDatabase = () => {
    Alert.alert(
      'خراب کردن دیتابیس',
      'دیتابیس محلی خراب می‌شود تا مسیر خودترمیم آزمایش شود. ادامه می‌دهید؟',
      [
        { text: 'انصراف', style: 'cancel' },
        {
          text: 'خراب کردن',
          style: 'destructive',
          onPress: async () => {
            await debugCorruptDatabase().catch(() => {});
            await loadFiles('refresh').catch(() => {});
            await refreshCacheState().catch(() => {});
          },
        },
      ],
    );
  };

  const handleClearCache = () => {
    if (cachedIds.size === 0 && cacheSize === 0) return;
    Alert.alert(
      'پاک‌کردن کل کش',
      `همه‌ی فایل‌های ذخیره‌شده (${cachedIds.size} فایل، ${formatCacheSize(cacheSize)}) از حافظه‌ی گوشی حذف می‌شوند. ادامه می‌دهید؟`,
      [
        { text: 'انصراف', style: 'cancel' },
        {
          text: 'پاک کردن',
          style: 'destructive',
          onPress: async () => {
            await clearPdfCache().catch(() => {});
            setNotice('');
            await refreshCacheState();
          },
        },
      ],
    );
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
        <View style={[styles.actions, { flexDirection: rowDirection }]}>
          {__DEV__ && (
            <Pressable onPress={handleCorruptDatabase} hitSlop={8}
              style={[styles.actionButton, { flexDirection: rowDirection }]}
              accessibilityRole="button" accessibilityLabel="خراب کردن دیتابیس برای آزمایش">
              <Text style={{ color: '#B3261E', fontSize: 11, fontWeight: '700' }}>خراب کردن DB (دیباگ)</Text>
            </Pressable>
          )}
          <Pressable onPress={handleClearCache} hitSlop={8}
            style={[styles.actionButton, { flexDirection: rowDirection }]}
            disabled={loadingFiles || (cachedIds.size === 0 && cacheSize === 0)}
            accessibilityRole="button" accessibilityLabel="پاک‌کردن کل کش">
            <Trash2 size={13} color={cachedIds.size === 0 ? ui.muted : '#B3261E'} />
            <Text style={{ color: cachedIds.size === 0 ? ui.muted : '#B3261E', fontSize: 11, fontWeight: '700' }}>پاک‌کردن کل کش</Text>
          </Pressable>
          <Pressable onPress={() => void loadFiles('refresh')} hitSlop={8}
            style={[styles.actionButton, { flexDirection: rowDirection }]} disabled={loadingFiles || refreshing}
            accessibilityRole="button" accessibilityLabel="بروزرسانی فهرست">
            <RefreshCw size={13} color={ui.blue} />
            <Text style={{ color: ui.blue, fontSize: 11, fontWeight: '700' }}>بروزرسانی</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.cacheInfo, { color: ui.muted, textAlign }]}>
        حجم کش: {formatCacheSize(cacheSize)}{cachedIds.size > 0 ? ` · ${cachedIds.size} فایل ذخیره‌شده` : ''}
      </Text>

      {loadingFiles && <ActivityIndicator style={{ marginVertical: 16 }} color={ui.accent} />}
      {!!filesError && <Text style={[styles.error, { textAlign }]}>{filesError}</Text>}
      {offlineFiles && <Text style={[styles.note, { textAlign }]}>حالت آفلاین: فقط فایل‌های ذخیره‌شده قابل باز شدن هستند.</Text>}
      {!loadingFiles && !filesError && !storageConfigured && (
        <Text style={[styles.note, { textAlign }]}>
          لینک فضای ذخیره‌سازی هنوز روی سرور تنظیم نشده است.
        </Text>
      )}
      {!!notice && <Text style={[styles.notice, { textAlign }]}>{notice}</Text>}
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
      {remote.map(doc => {
        const saved = cachedIds.has(doc.id);
        return (
          <Pressable key={doc.id}
            onPress={() => router.push({ pathname: '/document/[id]', params: { id: doc.id, page: doc.pageNumber ? String(doc.pageNumber) : undefined } })}
            style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
            <View style={[styles.docTitleRow, { flexDirection: rowDirection }]}>
              <Text style={[styles.title, { color: ui.text, textAlign, flex: 1 }]} numberOfLines={2}>{doc.title}</Text>
              {saved && <Text style={styles.savedBadge}>ذخیره‌شده</Text>}
            </View>
            {!!doc.pageNumber && <Text style={[styles.code, { color: ui.blue, textAlign }]}>صفحه {doc.pageNumber}</Text>}
            {!!doc.snippets?.[0] && (
              <Text style={[styles.summary, { color: ui.muted, textAlign }]} numberOfLines={3}>{doc.snippets[0]}</Text>
            )}
          </Pressable>
        );
      })}
      {hasMore && (
        <Pressable onPress={loadMore} style={styles.more} disabled={loadingMore}>
          {loadingMore ? <ActivityIndicator color={ui.accent} /> : <Text style={{ color: ui.blue, fontWeight: '700' }}>نمایش بیشتر</Text>}
        </Pressable>
      )}
    </View>
  ) : null;

  const renderItem = ({ item }: { item: StandardFile }) => {
    const busy = busyId === item.id;
    const cached = cachedIds.has(item.id);
    const disabled = busy || !item.available;
    const offlineLocked = offlineFiles && !cached;
    return (
      <Pressable
        onPress={() => void handleOpen(item)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${cached ? 'باز کردن' : 'دانلود'} ${item.fileName}`}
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
            <Text style={[styles.title, { color: ui.text, textAlign }]} numberOfLines={2}>{displayFileName(item.fileName)}</Text>
            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <Text style={[styles.code, { color: ui.muted }]}>{formatSize(item.size)}</Text>
              <Text style={styles.pdfBadge}>PDF</Text>
              {cached && <Text style={styles.savedBadge}>ذخیره‌شده</Text>}
              {cached && offlineFiles && <Text style={styles.offlineBadge}>آفلاین</Text>}
              {offlineLocked && <Text style={styles.lockedBadge}>نیاز به اتصال</Text>}
            </View>
          </View>
          {busy ? (
            <ActivityIndicator size="small" color={ui.accent} />
          ) : cached ? (
            <Check size={18} color="#008957" />
          ) : (
            <Download size={17} color={item.available ? ui.blue : ui.muted} />
          )}
        </View>
        {busy && (
          <View style={styles.progressWrap}>
            <View style={[styles.progressTrack, { backgroundColor: ui.surfaceAlt }]}>
              <View style={[styles.progressFill, { width: `${Math.max(0, Math.min(100, progress))}%` }]} />
            </View>
            <Text style={[styles.downloading, { textAlign }]}>
              در حال دانلود... {progress > 0 ? `${progress}٪` : ''}
            </Text>
          </View>
        )}
        {!item.available && (
          <Text style={[styles.downloading, { color: ui.muted, textAlign }]}>لینک دانلود تنظیم نشده</Text>
        )}
        {offlineLocked && !busy && (
          <Text style={[styles.downloading, { color: '#A15B00', textAlign }]}>برای مشاهده این فایل نیاز به اینترنت است</Text>
        )}
        {cached && !busy && (
          <Pressable
            onPress={(event) => {
              event.stopPropagation?.();
              handleRemoveFromCache(item);
            }}
            style={[styles.removeRow, { flexDirection: rowDirection }]}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`حذف ${item.fileName} از کش`}
          >
            <Trash2 size={12} color="#B3261E" />
            <Text style={{ color: '#B3261E', fontSize: 11, fontWeight: '700' }}>حذف از کش</Text>
          </Pressable>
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
  sectionRow: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 8, flexWrap: 'wrap' },
  section: { fontSize: 13, fontWeight: '800' },
  actions: { alignItems: 'center', gap: 12 },
  actionButton: { alignItems: 'center', gap: 5 },
  cacheInfo: { fontSize: 11, fontWeight: '700', marginBottom: 8 },
  refresh: { alignItems: 'center', gap: 5 },
  note: { color: '#A15B00', fontSize: 12, marginBottom: 8, lineHeight: 19 },
  notice: { color: '#0B5C4A', backgroundColor: '#E6F5EF', borderRadius: 10, padding: 9, fontSize: 12, marginBottom: 8 },
  error: { color: '#B3261E', marginBottom: 8, fontSize: 12 },
  more: { alignItems: 'center', padding: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 9 },
  cardHead: { alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, fontWeight: '800', lineHeight: 20 },
  docTitleRow: { alignItems: 'center', gap: 8 },
  metaRow: { alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 7 },
  code: { fontSize: 10, fontWeight: '700' },
  pdfBadge: { fontSize: 9, fontWeight: '800', color: '#FFFFFF', backgroundColor: '#D92D20', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 1 },
  savedBadge: { fontSize: 9, fontWeight: '800', color: '#007A4D', backgroundColor: '#D8F2E5', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 1 },
  offlineBadge: { fontSize: 9, fontWeight: '800', color: '#A15B00', backgroundColor: '#FFF4D6', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 1 },
  lockedBadge: { fontSize: 9, fontWeight: '800', color: '#6B7972', backgroundColor: '#E9EFEB', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 1 },
  summary: { fontSize: 12, lineHeight: 21, marginTop: 9 },
  downloading: { fontSize: 11, fontWeight: '700', color: '#0B5C4A', marginTop: 6 },
  progressWrap: { marginTop: 8 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: '#00A86B' },
  removeRow: { alignItems: 'center', gap: 4, marginTop: 9, alignSelf: 'flex-start' },
  emptyBox: { alignItems: 'center', paddingVertical: 28 },
});
