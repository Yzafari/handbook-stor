import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { useAuth } from '../core/auth/AuthContext';
import {
  deleteNotebookEntry,
  listNotebookEntries,
  saveNotebookEntry,
} from '../core/offline/repository';
import { resolveNotebookConflict, runSync } from '../core/sync/transport';
import { getProjects, type Project } from '../core/network/projects';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { NotebookEditor } from '../features/notebook/NotebookEditor';
import { NotebookViewer } from '../features/notebook/NotebookViewer';
import { exportNotebookPdf } from '../features/notebook/notebookPdf.service';
import {
  NOTEBOOK_CATEGORIES,
  categoryTitle,
  getNotebookLabels,
} from '../features/notebook/notebookLabels';

type Entry = Awaited<ReturnType<typeof listNotebookEntries>>[number];

type NotebookScreenProps = {
  embedded?: boolean;
  onBack?: () => void;
};

type DateFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH';

function jalali(iso: string | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleDateString('fa-IR');
  } catch {
    return iso.slice(0, 10);
  }
}

export default function NotebookScreen({ embedded = false, onBack }: NotebookScreenProps = {}) {
  const router = useRouter();
  const { user } = useAuth();
  const { language, direction } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const labels = useMemo(() => getNotebookLabels(language), [language]);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<DateFilter>('ALL');
  const [sortDesc, setSortDesc] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewerEntry, setViewerEntry] = useState<Entry | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [exporting, setExporting] = useState(false);

  const refresh = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError('');
    try {
      const rows = await listNotebookEntries(user.id);
      setEntries(rows.filter((row: Entry) => row.syncStatus !== 'DELETED'));
    } catch {
      setError(labels('readError'));
    } finally {
      setLoading(false);
    }
  }, [user?.id, labels]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!user?.id) return;
    getProjects()
      .then((items: Project[]) => setProjects(items.map((item) => ({ id: item.id, name: item.name }))))
      .catch(() => {});
  }, [user?.id]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const now = Date.now();
    const limits: Record<Exclude<DateFilter, 'ALL'>, number> = {
      TODAY: 24 * 60 * 60 * 1000,
      WEEK: 7 * 24 * 60 * 60 * 1000,
      MONTH: 30 * 24 * 60 * 60 * 1000,
    };
    const list = entries.filter((entry) => {
      if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) return false;
      if (term && !`${entry.title}\n${entry.body}`.toLowerCase().includes(term)) return false;
      if (dateFilter !== 'ALL') {
        const stamp = new Date(entry.updatedAt).getTime();
        if (!Number.isFinite(stamp) || now - stamp > limits[dateFilter]) return false;
      }
      return true;
    });
    const sorted = [...list].sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
    if (sortDesc) sorted.reverse();
    return sorted;
  }, [entries, search, categoryFilter, dateFilter, sortDesc]);

  const pinnedEntries = filtered.filter((entry) => entry.pinned);
  const otherEntries = filtered.filter((entry) => !entry.pinned);

  const syncBadge = (entry: Entry): { text: string; color: string; bg: string } => {
    if (entry.syncStatus === 'SYNCED') return { text: labels('syncSynced'), color: '#057A55', bg: 'rgba(5,122,85,0.12)' };
    if (entry.syncStatus === 'CONFLICT') return { text: labels('syncConflict'), color: '#B3261E', bg: 'rgba(179,38,30,0.12)' };
    return { text: labels('syncPending'), color: '#965000', bg: 'rgba(150,80,0,0.12)' };
  };

  const toggleSelect = (entryId: string) => {
    setSelectedIds((current) => (current.includes(entryId) ? current.filter((id) => id !== entryId) : [...current, entryId]));
  };

  const togglePin = async (entry: Entry) => {
    if (!user?.id) return;
    try {
      await saveNotebookEntry({
        userId: user.id,
        entryId: entry.entryId,
        title: entry.title,
        body: entry.body,
        category: entry.category,
        pinned: !entry.pinned,
        projectId: entry.projectId,
        createdAt: entry.createdAt,
        attachments: entry.attachments,
      });
      void runSync(user.id).catch(() => {});
      Alert.alert('', entry.pinned ? labels('unpinDone') : labels('pinDone'));
      await refresh();
    } catch (caught: any) {
      Alert.alert('', caught?.message || labels('saveError'));
    }
  };

  const confirmDelete = (entry: Entry) => {
    if (!user?.id) return;
    Alert.alert(labels('deleteConfirmTitle'), labels('deleteConfirmMessage'), [
      { text: labels('cancel'), style: 'cancel' },
      {
        text: labels('delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteNotebookEntry(user.id, entry.entryId);
            void runSync(user.id).catch(() => {});
            setViewerEntry(null);
            setSelectedIds((current) => current.filter((id) => id !== entry.entryId));
            await refresh();
          } catch (caught: any) {
            Alert.alert('', caught?.message || labels('saveError'));
          }
        },
      },
    ]);
  };

  const runPdfExport = async (list: Entry[], title: string) => {
    if (exporting) return;
    if (!list.length) {
      Alert.alert('', labels('noPdfSelection'));
      return;
    }
    setExporting(true);
    try {
      const ordered = [...list].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      await exportNotebookPdf(ordered, title);
    } catch (caught: any) {
      Alert.alert('', caught?.message || labels('pdfError'));
    } finally {
      setExporting(false);
    }
  };

  const openNewEditor = () => {
    setEditingEntry(null);
    setEditorOpen(true);
  };

  const openEdit = (entry: Entry) => {
    setViewerEntry(null);
    setEditingEntry(entry);
    setEditorOpen(true);
  };

  const card = (entry: Entry) => {
    const badge = syncBadge(entry);
    const attachments = entry.attachments || [];
    const imageCount = attachments.filter((item) => item.kind === 'image' || item.mimeType?.startsWith('image/')).length;
    const fileCount = attachments.length - imageCount;
    const selected = selectedIds.includes(entry.entryId);
    return (
      <View
        key={entry.entryId}
        style={[
          styles.card,
          { backgroundColor: ui.surface, borderColor: selected ? '#0A7F9E' : ui.border },
          selected && styles.cardSelected,
        ]}
      >
        <View style={[styles.cardHead, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => toggleSelect(entry.entryId)}
            style={[styles.checkBox, { borderColor: selected ? '#0A7F9E' : ui.border, backgroundColor: selected ? '#0A7F9E' : 'transparent' }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={labels('pdfSelected')}
          >
            {selected && <Text style={styles.checkMark}>✓</Text>}
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => setViewerEntry(entry)}>
            <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
              {entry.pinned && <Text style={[styles.miniBadge, { color: '#965000', backgroundColor: 'rgba(245,163,0,0.16)' }]}>📌 {labels('pin')}</Text>}
              <Text style={[styles.miniBadge, { color: '#0B6B63', backgroundColor: 'rgba(0,210,196,0.14)' }]}>{categoryTitle(entry.category, language)}</Text>
            </View>
            <Text style={[styles.cardTitle, { color: ui.text, textAlign }]} numberOfLines={2}>{entry.title}</Text>
            <Text style={[styles.cardBody, { color: ui.muted, textAlign }]} numberOfLines={3}>{entry.body}</Text>
          </Pressable>
        </View>

        <Text style={[styles.cardMeta, { color: ui.muted, textAlign }]}>
          {labels('createdAt')}: {jalali(entry.createdAt)} · {labels('updatedAt')}: {jalali(entry.updatedAt)}
        </Text>

        <View style={[styles.badgeRow, { flexDirection: rowDirection, marginTop: 6 }]}>
          {imageCount > 0 && <Text style={[styles.miniBadge, { color: '#0B6B63', backgroundColor: 'rgba(0,210,196,0.14)' }]}>🖼 {imageCount} {labels('images')}</Text>}
          {fileCount > 0 && <Text style={[styles.miniBadge, { color: '#0B4A8B', backgroundColor: 'rgba(10,108,214,0.12)' }]}>📄 {fileCount} {labels('files')}</Text>}
          <Text style={[styles.miniBadge, { color: '#057A55', backgroundColor: 'rgba(5,122,85,0.12)' }]}>{labels('localSaved')}</Text>
          <Text style={[styles.miniBadge, { color: badge.color, backgroundColor: badge.bg }]}>{badge.text}</Text>
        </View>

        <View style={[styles.actionsRow, { flexDirection: rowDirection, borderTopColor: ui.border }]}>
          <Pressable onPress={() => setViewerEntry(entry)} style={[styles.actionBtn, { backgroundColor: ui.surfaceAlt }]}>
            <Text style={[styles.actionText, { color: ui.text }]}>{labels('view')}</Text>
          </Pressable>
          <Pressable onPress={() => openEdit(entry)} style={[styles.actionBtn, { backgroundColor: 'rgba(10,127,158,0.12)' }]}>
            <Text style={[styles.actionText, { color: '#0A7F9E' }]}>{labels('edit')}</Text>
          </Pressable>
          <Pressable onPress={() => void togglePin(entry)} style={[styles.actionBtn, { backgroundColor: 'rgba(245,163,0,0.14)' }]}>
            <Text style={[styles.actionText, { color: '#965000' }]}>{entry.pinned ? labels('unpin') : labels('pin')}</Text>
          </Pressable>
          <Pressable onPress={() => void runPdfExport([entry], `یادداشت ${entry.title}`)} style={[styles.actionBtn, { backgroundColor: '#0B2F63' }]}>
            <Text style={[styles.actionText, { color: '#FFFFFF' }]}>{labels('pdf')}</Text>
          </Pressable>
          <Pressable onPress={() => confirmDelete(entry)} style={[styles.actionBtn, { backgroundColor: 'rgba(198,40,40,0.12)' }]}>
            <Text style={[styles.actionText, { color: '#B3261E' }]}>{labels('delete')}</Text>
          </Pressable>
        </View>

        {entry.syncStatus === 'CONFLICT' && user?.id && (
          <View style={[styles.conflictRow, { flexDirection: rowDirection }]}>
            <Pressable
              style={[styles.conflictBtn, { backgroundColor: 'rgba(245,163,0,0.18)' }]}
              onPress={async () => {
                try { await resolveNotebookConflict(user.id, entry.entryId, 'LOCAL'); await refresh(); }
                catch (caught: any) { setError(caught?.message || labels('saveError')); }
              }}
            >
              <Text style={{ color: '#965000', fontSize: 11, fontWeight: '800' }}>{labels('keepMine')}</Text>
            </Pressable>
            <Pressable
              style={[styles.conflictBtn, { backgroundColor: 'rgba(5,122,85,0.14)' }]}
              onPress={async () => {
                try { await resolveNotebookConflict(user.id, entry.entryId, 'SERVER'); await refresh(); }
                catch (caught: any) { setError(caught?.message || labels('saveError')); }
              }}
            >
              <Text style={{ color: '#057A55', fontSize: 11, fontWeight: '800' }}>{labels('useServer')}</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: ui.bg }]}>
        <View style={styles.loginBox}>
          <Text style={[styles.loginTitle, { color: ui.text }]}>{labels('loginToSave')}</Text>
          <Pressable style={styles.loginBtn} onPress={() => router.push('/login')}>
            <Text style={styles.loginBtnText}>{labels('login')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const selectedEntries = entries.filter((entry) => selectedIds.includes(entry.entryId));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: ui.bg }, embedded && styles.embedded]} edges={embedded ? [] : ['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={['#0E4A6E', '#0B2F63', '#06152B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={[styles.heroTop, { flexDirection: rowDirection }]}>
            {embedded && onBack ? (
              <Pressable onPress={onBack} style={styles.heroBack}>
                <Text style={styles.heroBackText}>‹ {labels('close')}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.heroBack}>
                <Text style={styles.heroBackText}>‹</Text>
              </Pressable>
            )}
            <Text style={styles.heroKicker}>📘 دفترچه فنی مهندسی</Text>
          </View>
          <Text style={styles.heroTitle}>{labels('title')}</Text>
          <Text style={[styles.heroSubtitle, { textAlign: textAlign, writingDirection: direction }]}>{labels('heroSubtitle')}</Text>
          <View style={[styles.heroActions, { flexDirection: rowDirection }]}>
            <Pressable onPress={openNewEditor} style={styles.heroPrimary}>
              <Text style={styles.heroPrimaryText}>＋ {labels('newNote')}</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setSyncing(true);
                try {
                  await runSync(user.id).catch(() => {});
                  await refresh();
                } finally { setSyncing(false); }
              }}
              style={styles.heroSecondary}
            >
              {syncing ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.heroSecondaryText}>↻ {labels('refresh')}</Text>}
            </Pressable>
          </View>
        </LinearGradient>

        <View style={[styles.filtersCard, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={labels('searchPlaceholder')}
            placeholderTextColor={ui.muted}
            style={[styles.searchInput, { backgroundColor: ui.surfaceAlt, borderColor: ui.border, color: ui.text, textAlign }]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            <Pressable onPress={() => setCategoryFilter('ALL')} style={[styles.chip, { backgroundColor: categoryFilter === 'ALL' ? '#0B2F63' : ui.surfaceAlt, borderColor: ui.border }]}>
              <Text style={{ color: categoryFilter === 'ALL' ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{labels('all')}</Text>
            </Pressable>
            {NOTEBOOK_CATEGORIES.map((item) => {
              const active = categoryFilter === item.value;
              return (
                <Pressable key={item.value} onPress={() => setCategoryFilter(item.value)} style={[styles.chip, { backgroundColor: active ? '#0A7F9E' : ui.surfaceAlt, borderColor: ui.border }]}>
                  <Text style={{ color: active ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{item.fa}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {([
              ['ALL', labels('filterAllDates')],
              ['TODAY', labels('filterToday')],
              ['WEEK', labels('filterWeek')],
              ['MONTH', labels('filterMonth')],
            ] as Array<[DateFilter, string]>).map(([value, label]) => {
              const active = dateFilter === value;
              return (
                <Pressable key={value} onPress={() => setDateFilter(value)} style={[styles.chip, { backgroundColor: active ? '#0B2F63' : ui.surfaceAlt, borderColor: ui.border }]}>
                  <Text style={{ color: active ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{label}</Text>
                </Pressable>
              );
            })}
            <Pressable onPress={() => setSortDesc((value) => !value)} style={[styles.chip, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
              <Text style={{ color: ui.text, fontSize: 11, fontWeight: '700' }}>{sortDesc ? `↓ ${labels('sortNewest')}` : `↑ ${labels('sortOldest')}`}</Text>
            </Pressable>
          </ScrollView>
          <View style={[styles.pdfRow, { flexDirection: rowDirection }]}>
            <Pressable
              onPress={() => void runPdfExport(selectedEntries, 'یادداشت‌های انتخاب‌شده دفترچه فنی')}
              disabled={exporting || !selectedEntries.length}
              style={[styles.pdfBtn, { backgroundColor: '#0B2F63', opacity: exporting || !selectedEntries.length ? 0.5 : 1 }]}
            >
              {exporting ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.pdfBtnText}>⬇ {labels('pdfSelected')} ({selectedEntries.length})</Text>}
            </Pressable>
            <Pressable
              onPress={() => void runPdfExport(entries, 'دفترچه فنی')}
              disabled={exporting || !entries.length}
              style={[styles.pdfBtnOutline, { borderColor: ui.border, backgroundColor: ui.surfaceAlt, opacity: exporting || !entries.length ? 0.5 : 1 }]}
            >
              <Text style={{ color: ui.text, fontSize: 11, fontWeight: '800' }}>⬇ {labels('pdfAll')}</Text>
            </Pressable>
          </View>
        </View>

        {!!error && <Text style={[styles.error, { textAlign }]}>{error}</Text>}

        {loading && !entries.length ? (
          <ActivityIndicator color="#0A7F9E" style={{ marginVertical: 24 }} />
        ) : entries.length === 0 ? (
          <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>{labels('empty')}</Text>
        ) : filtered.length === 0 ? (
          <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>{labels('emptyFilter')}</Text>
        ) : (
          <View>
            {pinnedEntries.length > 0 && (
              <View>
                <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>📌 {labels('pinnedSection')}</Text>
                {pinnedEntries.map(card)}
              </View>
            )}
            {otherEntries.length > 0 && (
              <View>
                {pinnedEntries.length > 0 && <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>{labels('otherSection')}</Text>}
                {otherEntries.map(card)}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <NotebookEditor
        visible={editorOpen}
        entry={editingEntry}
        userId={user.id}
        projects={projects}
        labels={labels}
        ui={ui}
        textAlign={textAlign}
        rowDirection={rowDirection}
        onClose={() => setEditorOpen(false)}
        onSaved={(message) => {
          setEditorOpen(false);
          Alert.alert('', message);
          void refresh();
        }}
      />

      <NotebookViewer
        entry={viewerEntry}
        labels={labels}
        language={language}
        ui={ui}
        textAlign={textAlign}
        rowDirection={rowDirection}
        exporting={exporting}
        onClose={() => setViewerEntry(null)}
        onEdit={openEdit}
        onExportPdf={(entry) => void runPdfExport([entry], `یادداشت ${entry.title}`)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  embedded: { paddingHorizontal: 0 },
  scrollContent: { padding: 12, paddingBottom: 36 },
  loginBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  loginTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  loginBtn: { backgroundColor: '#0A7F9E', borderRadius: 12, paddingHorizontal: 22, paddingVertical: 12 },
  loginBtnText: { color: '#FFFFFF', fontWeight: '800' },
  hero: { borderRadius: 22, padding: 16, marginBottom: 12, overflow: 'hidden' },
  heroTop: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  heroBack: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroBackText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  heroKicker: { color: '#8FE9E1', fontSize: 10, fontWeight: '700' },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', textAlign: 'right' },
  heroSubtitle: { color: '#D7E5F4', fontSize: 11.5, lineHeight: 20, marginTop: 4 },
  heroActions: { gap: 8, marginTop: 12 },
  heroPrimary: { backgroundColor: '#F5B301', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', flex: 1.2 },
  heroPrimaryText: { color: '#06152B', fontWeight: '900', fontSize: 12 },
  heroSecondary: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', flex: 1 },
  heroSecondaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  filtersCard: { borderWidth: 1, borderRadius: 16, padding: 10, gap: 8, marginBottom: 12 },
  searchInput: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  chipsRow: { gap: 6, paddingVertical: 2 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  pdfRow: { gap: 8, marginTop: 2 },
  pdfBtn: { flex: 1, borderRadius: 11, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  pdfBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  pdfBtnOutline: { flex: 1, borderWidth: 1, borderRadius: 11, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  error: { color: '#B3261E', fontSize: 12, marginBottom: 10 },
  emptyText: { fontSize: 12, textAlign: 'center', marginVertical: 24 },
  sectionTitle: { fontSize: 13, fontWeight: '900', marginTop: 6, marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 10 },
  cardSelected: { borderWidth: 2 },
  cardHead: { alignItems: 'flex-start', gap: 8 },
  checkBox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkMark: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  badgeRow: { flexWrap: 'wrap', gap: 5, alignItems: 'center' },
  miniBadge: { fontSize: 9.5, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  cardTitle: { fontSize: 14, fontWeight: '900', marginTop: 6 },
  cardBody: { fontSize: 11.5, lineHeight: 20, marginTop: 4 },
  cardMeta: { fontSize: 10, marginTop: 8 },
  actionsRow: { flexWrap: 'wrap', gap: 5, marginTop: 10, paddingTop: 10, borderTopWidth: 1 },
  actionBtn: { borderRadius: 9, paddingHorizontal: 9, paddingVertical: 6 },
  actionText: { fontSize: 10.5, fontWeight: '800' },
  conflictRow: { gap: 8, marginTop: 8 },
  conflictBtn: { flex: 1, borderRadius: 9, paddingVertical: 8, alignItems: 'center' },
});
