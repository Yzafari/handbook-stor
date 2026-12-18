import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveMediaUrl } from '../../core/network/notebook';
import type { NotebookAttachment } from '../../core/offline/repository';
import { categoryTitle, type NotebookLabelKey } from './notebookLabels';
import type { Ui } from '../../core/theme/gridhandUi';

type Entry = {
  entryId: string;
  title: string;
  body: string;
  category: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  syncStatus: string;
  version: number;
  serverVersion: number;
  projectId: string | null;
  attachments: NotebookAttachment[];
};

type Props = {
  entry: Entry | null;
  labels: (key: NotebookLabelKey) => string;
  language: 'fa' | 'ku' | 'en';
  ui: Ui;
  textAlign: 'left' | 'right';
  rowDirection: 'row' | 'row-reverse';
  exporting: boolean;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onExportPdf: (entry: Entry) => void;
};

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

export function NotebookViewer({ entry, labels, language, ui, textAlign, rowDirection, exporting, onClose, onEdit, onExportPdf }: Props) {
  const insets = useSafeAreaInsets();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  if (!entry) return null;

  return (
    <Modal visible={Boolean(entry)} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: ui.bg }]} edges={['top', 'left', 'right']}>
        <View style={[styles.header, { backgroundColor: '#0B2F63' }]}>
          <View style={styles.flex}>
            <Text style={styles.category}>{categoryTitle(entry.category, language)}</Text>
            <Text style={styles.title} numberOfLines={2}>{entry.title}</Text>
            <Text style={styles.meta}>
              {labels('createdAt')}: {jalali(entry.createdAt)} · {labels('updatedAt')}: {jalali(entry.updatedAt)}
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={labels('close')}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text selectable style={[styles.body, { color: ui.text, textAlign }]}>{entry.body}</Text>
          {(entry.attachments || []).map((item, index) => {
            const isImage = item.kind === 'image' || item.mimeType?.startsWith('image/');
            const failed = failedImages[item.id];
            return (
              <View key={item.id} style={[styles.figure, { backgroundColor: ui.surface, borderColor: ui.border }]}>
                {isImage ? (
                  failed ? (
                    <Text style={{ color: ui.muted, fontSize: 12, textAlign }}>تصویر «{item.name || index + 1}» در دسترس نیست.</Text>
                  ) : (
                    <Image
                      source={{ uri: resolveMediaUrl(item.url) }}
                      style={styles.image}
                      resizeMode="contain"
                      onError={() => setFailedImages((current) => ({ ...current, [item.id]: true }))}
                    />
                  )
                ) : (
                  <Text style={{ color: ui.text, fontSize: 12, fontWeight: '700', textAlign }}>📄 {item.name || 'فایل پیوست'}</Text>
                )}
                {!!item.caption && (
                  <Text style={[styles.caption, { color: ui.muted, textAlign }]}>{item.caption}</Text>
                )}
              </View>
            );
          })}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: ui.surface, borderColor: ui.border, paddingBottom: Math.max(insets.bottom, 12), flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => onExportPdf(entry)}
            disabled={exporting}
            style={[styles.primaryBtn, { backgroundColor: '#0B2F63', opacity: exporting ? 0.6 : 1 }]}
            accessibilityRole="button"
          >
            {exporting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>⬇ {labels('pdfSingle')}</Text>}
          </Pressable>
          <Pressable onPress={() => onEdit(entry)} style={[styles.secondaryBtn, { borderColor: ui.border }]} accessibilityRole="button">
            <Text style={{ color: ui.text, fontWeight: '800', fontSize: 12 }}>{labels('edit')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  category: { color: '#8FE9E1', fontSize: 10, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', textAlign: 'right', marginTop: 2 },
  meta: { color: '#C9DAEA', fontSize: 10, marginTop: 3, textAlign: 'right' },
  closeBtn: { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 30 },
  body: { fontSize: 14, lineHeight: 28 },
  figure: { borderWidth: 1, borderRadius: 14, padding: 10, marginTop: 14 },
  image: { width: '100%', height: 240, borderRadius: 10 },
  caption: { fontSize: 12, lineHeight: 22, marginTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(120,140,160,0.25)', paddingTop: 8 },
  footer: { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 10, gap: 10 },
  primaryBtn: { flex: 1.5, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  secondaryBtn: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
});
