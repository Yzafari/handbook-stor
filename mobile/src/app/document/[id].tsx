import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Sharing from 'expo-sharing';
import { api } from '../../core/network/api';
import { useAuth } from '../../core/auth/AuthContext';
import { cacheDocument, getCachedDocument, removeCachedDocument } from '../../core/offline/repository';
import type { SearchDocument } from '../../core/search/search';
import { useAppSettings } from '../../core/settings/AppSettingsContext';
import {
  NEED_INTERNET_MESSAGE,
  OFFLINE_NOTICE,
  downloadPdf,
  getCachedPdf,
  isOnline,
  removeCachedPdf,
  type CachedPdf,
} from '../../core/offline/pdfCache';

type CacheableDocument = SearchDocument & { checksumSha256?: string | null; contentHash?: string | null };

function documentVersion(document: CacheableDocument): string {
  return document.checksumSha256 || document.contentHash || document.updatedAt || String(document.id);
}

export default function DocumentScreen() {
  const params = useLocalSearchParams<{ id: string; page?: string }>();
  const { id } = params;
  const router = useRouter();
  const { user } = useAuth();
  const { t, isDark, direction } = useAppSettings();
  const userId = user?.id ?? 'guest';
  const documentId = String(id);
  const [document, setDocument] = useState<CacheableDocument | null>(null);
  const [cachedFile, setCachedFile] = useState<CachedPdf | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const localUri = cachedFile?.localUri ?? null;

  const refreshCached = useCallback(async () => {
    const file = await getCachedPdf(userId, documentId).catch(() => null);
    setCachedFile(file);
    return file;
  }, [userId, documentId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const cachedRow = await getCachedDocument(userId, documentId).catch(() => null);
      const file = await getCachedPdf(userId, documentId).catch(() => null);
      if (active) {
        if (file) setCachedFile(file);
        if (cachedRow?.metadata) setDocument(cachedRow.metadata as CacheableDocument);
      }
      try {
        const response = await api.get(`/documents/${encodeURIComponent(documentId)}`);
        const latest = (response.data?.data?.document ?? response.data?.data) as CacheableDocument | undefined;
        if (active && latest) {
          setDocument(latest);
          await cacheDocument({ userId, documentId, metadata: latest }).catch(() => {});
        }
      } catch (e: any) {
        if (active && !cachedRow?.metadata) setError(e?.response?.data?.error?.message || t('documentOnlineUnavailable'));
      } finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [documentId, userId, t]);

  const openLocal = async (uri: string, title?: string, mimeType?: string) => {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: mimeType || document?.mimeType || 'application/pdf', dialogTitle: title || document?.title });
      return;
    }
    const canOpen = await Linking.canOpenURL(uri).catch(() => false);
    if (canOpen) await Linking.openURL(uri);
    else throw new Error('باز کردن فایل در این دستگاه ممکن نیست');
  };

  const fetchAndCache = async (current: CacheableDocument, version: string): Promise<CachedPdf> => {
    const response = await api.get(`/documents/${encodeURIComponent(documentId)}/open-link`);
    const url = response.data?.data?.url;
    if (!url) throw new Error(t('documentDownloadLinkError'));
    return downloadPdf({
      userId,
      fileId: documentId,
      version,
      contentHash: current.checksumSha256 ?? current.contentHash ?? null,
      size: current.sizeBytes,
      mimeType: current.mimeType || 'application/pdf',
      title: current.title,
      url,
      expectedSha256: current.checksumSha256 ?? undefined,
      metadata: current as unknown as Record<string, unknown>,
      onProgress: setProgress,
    });
  };

  const openDocument = async () => {
    if (!document) return;
    setWorking(true); setError(''); setNotice(''); setProgress(0);
    try {
      const online = await isOnline();
      const version = documentVersion(document);
      const file = await refreshCached();

      if (file) {
        if (!online) {
          setNotice(OFFLINE_NOTICE);
          await openLocal(file.localUri, file.title, file.mimeType);
          return;
        }
        if (file.version === version) {
          await openLocal(file.localUri, file.title, file.mimeType);
          return;
        }
        // Server has a newer version: download it now and keep the old copy if download fails.
        try {
          const updated = await fetchAndCache(document, version);
          setCachedFile(updated);
          await openLocal(updated.localUri, updated.title, updated.mimeType);
        } catch (downloadError: any) {
          const stillCached = await refreshCached();
          if (stillCached) {
            setError(downloadError?.message || 'دریافت نسخه‌ی جدید ناموفق بود؛ نسخه‌ی ذخیره‌شده نمایش داده می‌شود.');
            await openLocal(stillCached.localUri, stillCached.title, stillCached.mimeType);
          } else throw downloadError;
        }
        return;
      }

      if (!online) throw new Error(NEED_INTERNET_MESSAGE);
      const downloaded = await fetchAndCache(document, version);
      setCachedFile(downloaded);
      await openLocal(downloaded.localUri, downloaded.title, downloaded.mimeType);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || t('documentOpenError'));
    } finally { setWorking(false); setProgress(0); }
  };

  const downloadOffline = async () => {
    if (!document) return;
    setWorking(true); setError(''); setNotice(''); setProgress(0);
    try {
      const online = await isOnline();
      if (!online) throw new Error(NEED_INTERNET_MESSAGE);
      const downloaded = await fetchAndCache(document, documentVersion(document));
      setCachedFile(downloaded);
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || e?.message || t('documentSaveOfflineError'));
    } finally { setWorking(false); setProgress(0); }
  };

  const removeOffline = async () => {
    if (!localUri) return;
    setWorking(true);
    try {
      await removeCachedPdf(userId, documentId);
      await removeCachedDocument(userId, documentId).catch(() => {});
      setCachedFile(null);
      setNotice('');
    } catch (e: any) { setError(e?.message || t('documentRemoveOfflineError')); }
    finally { setWorking(false); }
  };

  const offlineVersionStale = Boolean(cachedFile && document && cachedFile.version && cachedFile.version !== documentVersion(document));

  return (
    <SafeAreaView style={[styles.safe, isDark && styles.safeDark]}>
      <View style={[styles.header, direction === 'ltr' && styles.rowLtr]}><Pressable onPress={() => router.back()}><Text style={styles.back}>{t('back')}</Text></Pressable><Text style={[styles.heading, isDark && styles.textDark]}>{t('documentDetails')}</Text></View>
      {loading && !document ? <ActivityIndicator color="#00A86B" style={{ marginTop: 50 }} /> : document ? <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={styles.icon}>{document.mimeType === 'application/pdf' ? '📕' : '📄'}</Text>
        <Text style={[styles.title, isDark && styles.textDark]}>{document.title}</Text>
        {!!params.page && <Text style={styles.pageHint}>{t('pageResult')} {params.page}</Text>}
        <Text style={[styles.meta, isDark && styles.mutedDark]}>{document.originalName}</Text>
        {!!document.description && <Text style={[styles.description, isDark && styles.mutedDark, { textAlign: direction === 'rtl' ? 'right' : 'left' }]}>{document.description}</Text>}
        <View style={styles.details}><Text style={[styles.detail, isDark && styles.mutedDark]}>{t('size')}: {(document.sizeBytes / (1024 * 1024)).toFixed(2)} MB</Text><Text style={[styles.detail, isDark && styles.mutedDark]}>{t('pages')}: {document.pageCount ?? t('unknown')}</Text><Text style={[styles.detail, isDark && styles.mutedDark]}>{t('indexStatus')}: {document.indexStatus}</Text></View>
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <Pressable style={[styles.primary, working && styles.disabled]} onPress={openDocument} disabled={working}>{working ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{localUri ? t('openSaved') : t('openOriginal')}</Text>}</Pressable>
        {working && progress > 0 && (
          <View style={styles.progressWrap}>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.max(0, Math.min(100, progress))}%` }]} /></View>
            <Text style={[styles.progressText, isDark && styles.mutedDark]}>در حال دانلود... {progress}٪</Text>
          </View>
        )}
        {offlineVersionStale && <Text style={styles.stale}>{t('offlineStale')}</Text>}
        {!localUri ? <Pressable style={styles.secondary} onPress={downloadOffline} disabled={working}><Text style={styles.secondaryText}>{t('saveOffline')}</Text></Pressable>
          : <><Text style={styles.saved}>{t('offlineAvailable')}</Text><Pressable style={styles.remove} onPress={removeOffline} disabled={working}><Text style={styles.removeText}>{t('removeOffline')}</Text></Pressable></>}
      </View> : <Text style={styles.error}>{error || t('documentNotFound')}</Text>}
      {!!error && document && <Text style={styles.error}>{error}</Text>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: '#F5F7F8', paddingHorizontal: 16 }, safeDark: { backgroundColor: '#121212' }, textDark: { color: '#F4F7F5' }, mutedDark: { color: '#B4BDB8' }, cardDark: { backgroundColor: '#1E1E1E', borderColor: '#343A37' }, rowLtr: { flexDirection: 'row' }, header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 }, heading: { color: '#17231E', fontSize: 20, fontWeight: '800' }, back: { color: '#0077C8', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: '#E4ECE7', alignItems: 'center' }, icon: { fontSize: 42 }, title: { color: '#17231E', fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 12 }, meta: { color: '#7B8781', fontSize: 12, marginTop: 8, textAlign: 'center' }, description: { color: '#4E5D55', textAlign: 'right', lineHeight: 23, marginTop: 16, width: '100%' }, details: { width: '100%', borderTopWidth: 1, borderTopColor: '#EDF1EE', marginTop: 18, paddingTop: 12 }, detail: { color: '#637169', textAlign: 'right', marginVertical: 4, fontSize: 13 }, primary: { backgroundColor: '#00A86B', borderRadius: 13, padding: 15, alignItems: 'center', width: '100%', marginTop: 20 }, primaryText: { color: '#fff', fontWeight: '800' }, secondary: { backgroundColor: '#E8F5EF', borderRadius: 13, padding: 14, alignItems: 'center', width: '100%', marginTop: 9 }, secondaryText: { color: '#007A4D', fontWeight: '800' }, saved: { color: '#008957', fontSize: 11, marginTop: 12 }, remove: { padding: 12, marginTop: 5 }, removeText: { color: '#B3261E', fontWeight: '700', fontSize: 12 },   disabled: { opacity: 0.6 }, error: { color: '#B3261E', textAlign: 'right', marginTop: 16 },
  pageHint: { color: '#0077C8', fontSize: 12, fontWeight: '700', marginTop: 8, textAlign: 'center' },
  stale: { color: '#8A5A00', backgroundColor: '#FFF4D6', borderRadius: 10, padding: 10, fontSize: 12, marginTop: 12, textAlign: 'right', width: '100%' },
  notice: { color: '#0B5C4A', backgroundColor: '#E6F5EF', borderRadius: 10, padding: 10, fontSize: 12, marginTop: 12, textAlign: 'center', width: '100%' },
  progressWrap: { width: '100%', marginTop: 10 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#E4ECE7', overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: '#00A86B' },
  progressText: { color: '#637169', fontSize: 11, marginTop: 5, textAlign: 'center' },
});
