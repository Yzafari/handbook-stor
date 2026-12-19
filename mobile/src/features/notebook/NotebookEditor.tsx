import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { randomUUID } from 'expo-crypto';

import { saveNotebookEntry, type NotebookAttachment } from '../../core/offline/repository';
import { uploadNotebookAttachment, resolveMediaUrl } from '../../core/network/notebook';
import { runSync } from '../../core/sync/transport';
import { NOTEBOOK_CATEGORIES, DEFAULT_NOTEBOOK_CATEGORY, type NotebookLabelKey } from './notebookLabels';
import type { Ui } from '../../core/theme/gridhandUi';

type Entry = {
  entryId: string;
  title: string;
  body: string;
  category: string;
  pinned: boolean;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
  version?: number;
  serverVersion?: number;
  syncStatus?: string;
  attachments: NotebookAttachment[];
};

type ProjectOption = { id: string; name: string };

type Props = {
  visible: boolean;
  entry: Entry | null;
  userId: string;
  projects: ProjectOption[];
  labels: (key: NotebookLabelKey) => string;
  ui: Ui;
  textAlign: 'left' | 'right';
  rowDirection: 'row' | 'row-reverse';
  onClose: () => void;
  onSaved: (message: string) => void;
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

function mimeFromName(name = ''): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

async function persistLocal(uri: string, name: string): Promise<string> {
  try {
    const base = FileSystem.documentDirectory;
    if (!base) return uri;
    if (uri.startsWith(base)) return uri;
    const directory = `${base}notebook-attachments/`;
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});
    const safe = (name || 'file').replace(/[^A-Za-z0-9._-]/g, '_');
    const target = `${directory}${Date.now()}-${safe}`;
    await FileSystem.copyAsync({ from: uri, to: target });
    return target;
  } catch {
    return uri;
  }
}

export function NotebookEditor({ visible, entry, userId, projects, labels, ui, textAlign, rowDirection, onClose, onSaved }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_NOTEBOOK_CATEGORY);
  const [projectId, setProjectId] = useState('');
  const [createdAt, setCreatedAt] = useState(new Date().toISOString());
  const [dateText, setDateText] = useState('');
  const [attachments, setAttachments] = useState<NotebookAttachment[]>([]);
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle(entry?.title || '');
    setBody(entry?.body || '');
    setCategory(entry?.category || DEFAULT_NOTEBOOK_CATEGORY);
    setProjectId(entry?.projectId || '');
    setCreatedAt(entry?.createdAt || new Date().toISOString());
    setDateText((entry?.createdAt || new Date().toISOString()).slice(0, 10));
    setAttachments(Array.isArray(entry?.attachments) ? entry.attachments.map((item) => ({ ...item })) : []);
    setPinned(Boolean(entry?.pinned));
    setError('');
    setCameraOpen(false);
  }, [visible, entry]);

  const addAssets = async (assets: Array<{ uri: string; name?: string; mimeType?: string; size?: number }>, forceKind?: 'image' | 'file') => {
    if (!assets.length) return;
    setUploading(true);
    setError('');
    try {
      for (const asset of assets) {
        const mimeType = asset.mimeType || mimeFromName(asset.name);
        const kind = forceKind || (mimeType.startsWith('image/') ? 'image' : 'file');
        const localUri = await persistLocal(asset.uri, asset.name || `attachment-${Date.now()}`);
        let url = localUri;
        try {
          const uploaded = await uploadNotebookAttachment({ uri: localUri, name: asset.name, mimeType });
          url = uploaded.url;
        } catch {
          // Offline: keep the local file; the editor retries the upload on save.
        }
        setAttachments((current) => [
          ...current,
          {
            id: randomUUID(),
            kind,
            url,
            name: asset.name || (kind === 'image' ? 'تصویر' : 'فایل'),
            mimeType,
            size: asset.size || 0,
            caption: '',
          },
        ]);
      }
    } catch (caught: any) {
      setError(caught?.message || labels('uploadError'));
    } finally {
      setUploading(false);
    }
  };

  const pickGallery = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      await addAssets((result.assets || []).map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType || mimeFromName(asset.name), size: asset.size })), 'image');
    } catch (caught: any) {
      setError(caught?.message || labels('uploadError'));
    }
  };

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf'], multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      await addAssets((result.assets || []).map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType || 'application/pdf', size: asset.size })), 'file');
    } catch (caught: any) {
      setError(caught?.message || labels('uploadError'));
    }
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result?.granted) return;
    }
    setCameraOpen(true);
  };

  const capturePhoto = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8, skipProcessing: false });
      setCameraOpen(false);
      if (photo?.uri) {
        await addAssets([{ uri: photo.uri, name: `photo-${Date.now()}.jpg`, mimeType: 'image/jpeg' }], 'image');
      }
    } catch {
      setCameraOpen(false);
      setError(labels('cameraError'));
    }
  };

  const updateCaption = (id: string, caption: string) => {
    setAttachments((current) => current.map((item) => (item.id === id ? { ...item, caption } : item)));
  };

  const removeAttachment = (id: string) => {
    setAttachments((current) => current.filter((item) => item.id !== id));
  };

  const changeDate = (value: string) => {
    setDateText(value);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (match) {
      const date = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00`);
      if (!Number.isNaN(date.getTime())) setCreatedAt(date.toISOString());
    }
  };

  const save = async () => {
    if (saving) return;
    if (!title.trim() || !body.trim()) {
      setError(labels('titleBodyRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      let hasLocalOnly = false;
      const finalAttachments: NotebookAttachment[] = [];
      for (const item of attachments) {
        if (/^(file:|content:)/i.test(item.url)) {
          try {
            const uploaded = await uploadNotebookAttachment({ uri: item.url, name: item.name, mimeType: item.mimeType });
            finalAttachments.push({ ...item, url: uploaded.url });
          } catch {
            hasLocalOnly = true;
            finalAttachments.push(item);
          }
        } else {
          finalAttachments.push(item);
        }
      }
      await saveNotebookEntry({
        userId,
        entryId: entry?.entryId,
        title: title.trim(),
        body,
        category,
        pinned,
        projectId: projectId || null,
        createdAt,
        attachments: finalAttachments,
      });
      void runSync(userId).catch(() => {});
      onSaved(hasLocalOnly ? labels('offlineAttachment') : labels('saved'));
    } catch (caught: any) {
      setError(caught?.message || labels('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: ui.surfaceAlt, borderColor: ui.border, color: ui.text, textAlign }];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: ui.bg }]} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[styles.header, { backgroundColor: '#0B2F63' }]}>
            <View style={styles.flex}>
              <Text style={styles.headerHint}>دفترچه فنی مهندسی</Text>
              <Text style={styles.headerTitle} numberOfLines={1}>{entry ? labels('editNote') : labels('newNote')}</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={labels('close')}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.label, { color: ui.muted, textAlign }]}>{labels('titleLabel')}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={labels('titlePlaceholder')}
              placeholderTextColor={ui.muted}
              maxLength={120}
              style={inputStyle}
            />

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>{labels('categoryLabel')}</Text>
            <View style={[styles.chips, { flexDirection: rowDirection }]}>
              {NOTEBOOK_CATEGORIES.map((item) => {
                const active = category === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setCategory(item.value)}
                    style={[styles.chip, { backgroundColor: active ? '#0A7F9E' : ui.surface, borderColor: active ? '#0A7F9E' : ui.border }]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{item.fa}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>{labels('projectLabel')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
              <Pressable
                onPress={() => setProjectId('')}
                style={[styles.chip, { backgroundColor: !projectId ? '#0A7F9E' : ui.surface, borderColor: !projectId ? '#0A7F9E' : ui.border }]}
              >
                <Text style={{ color: !projectId ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{labels('noProject')}</Text>
              </Pressable>
              {projects.map((project) => {
                const active = projectId === project.id;
                return (
                  <Pressable
                    key={project.id}
                    onPress={() => setProjectId(project.id)}
                    style={[styles.chip, { backgroundColor: active ? '#0A7F9E' : ui.surface, borderColor: active ? '#0A7F9E' : ui.border }]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : ui.text, fontSize: 11, fontWeight: '700' }}>{project.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>{labels('dateLabel')} · {jalali(createdAt)}</Text>
            <TextInput
              value={dateText}
              onChangeText={changeDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={ui.muted}
              style={[inputStyle, { writingDirection: 'ltr' }]}
            />

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>{labels('bodyLabel')}</Text>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={labels('bodyPlaceholder')}
              placeholderTextColor={ui.muted}
              multiline
              scrollEnabled={false}
              textAlignVertical="top"
              style={[inputStyle, styles.bodyInput]}
            />

            <View style={[styles.attachmentCard, { backgroundColor: ui.surface, borderColor: ui.border }]}>
              <View style={[styles.attachmentHeader, { flexDirection: rowDirection }]}>
                <Text style={{ color: ui.text, fontWeight: '800', fontSize: 12 }}>{labels('attachments')}</Text>
                {uploading && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ActivityIndicator size="small" color={ui.blue} />
                    <Text style={{ color: ui.blue, fontSize: 11 }}>{labels('uploading')}</Text>
                  </View>
                )}
              </View>
              <View style={[styles.toolbar, { flexDirection: rowDirection }]}>
                <Pressable onPress={() => void pickGallery()} disabled={uploading} style={[styles.toolButton, { borderColor: ui.border, backgroundColor: ui.surfaceAlt, opacity: uploading ? 0.6 : 1 }]}>
                  <Text style={{ color: ui.text, fontSize: 11, fontWeight: '700' }}>🖼 {labels('gallery')}</Text>
                </Pressable>
                <Pressable onPress={() => void openCamera()} disabled={uploading} style={[styles.toolButton, { borderColor: ui.border, backgroundColor: ui.surfaceAlt, opacity: uploading ? 0.6 : 1 }]}>
                  <Text style={{ color: ui.text, fontSize: 11, fontWeight: '700' }}>📷 {labels('camera')}</Text>
                </Pressable>
                <Pressable onPress={() => void pickFile()} disabled={uploading} style={[styles.toolButton, { borderColor: ui.border, backgroundColor: ui.surfaceAlt, opacity: uploading ? 0.6 : 1 }]}>
                  <Text style={{ color: ui.text, fontSize: 11, fontWeight: '700' }}>📄 {labels('file')}</Text>
                </Pressable>
              </View>

              {attachments.map((item, index) => {
                const isImage = item.kind === 'image' || item.mimeType?.startsWith('image/');
                return (
                  <View key={item.id} style={[styles.attachmentItem, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
                    <View style={[styles.attachmentItemHead, { flexDirection: rowDirection }]}>
                      <Text numberOfLines={1} style={{ color: ui.text, fontSize: 11, fontWeight: '700', flex: 1, textAlign }}>
                        {isImage ? `${labels('images')} ${index + 1}` : `${labels('files')} ${index + 1}`}: {item.name || '—'}
                      </Text>
                      <Pressable onPress={() => removeAttachment(item.id)} style={styles.removeBtn}>
                        <Text style={{ color: ui.danger, fontSize: 10, fontWeight: '700' }}>{labels('remove')}</Text>
                      </Pressable>
                    </View>
                    {isImage ? (
                      <Image
                        source={{ uri: resolveMediaUrl(item.url) }}
                        style={styles.previewImage}
                        resizeMode="contain"
                        accessibilityLabel={item.name || 'attachment'}
                      />
                    ) : (
                      <Text style={{ color: ui.muted, fontSize: 11, marginTop: 6, textAlign }}>📄 {item.name || 'PDF'}</Text>
                    )}
                    <TextInput
                      value={item.caption || ''}
                      onChangeText={(value) => updateCaption(item.id, value)}
                      placeholder={labels('captionPlaceholder')}
                      placeholderTextColor={ui.muted}
                      multiline
                      style={[styles.captionInput, { backgroundColor: ui.surface, borderColor: ui.border, color: ui.text, textAlign }]}
                    />
                  </View>
                );
              })}
            </View>

            {!!error && <Text style={[styles.error, { textAlign }]}>{error}</Text>}
          </ScrollView>

          <View style={[styles.footer, { backgroundColor: ui.surface, borderColor: ui.border, paddingBottom: Math.max(insets.bottom, 12), flexDirection: rowDirection }]}>
            <Pressable onPress={onClose} style={[styles.footerCancel, { borderColor: ui.border }]} accessibilityRole="button">
              <Text style={{ color: ui.text, fontWeight: '800', fontSize: 13 }}>{labels('cancel')}</Text>
            </Pressable>
            <Pressable
              onPress={() => void save()}
              disabled={saving || uploading}
              style={[styles.footerSave, { backgroundColor: '#0A7F9E', opacity: saving || uploading ? 0.6 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={entry ? labels('saveEdit') : labels('save')}
            >
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>{entry ? labels('saveEdit') : labels('save')}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>

        {cameraOpen && (
          <View style={styles.cameraOverlay}>
            {!permission?.granted ? (
              <View style={styles.cameraPermission}>
                <Text style={styles.cameraPermissionTitle}>{labels('cameraPermission')}</Text>
                <Text style={styles.cameraPermissionText}>{labels('cameraPermissionText')}</Text>
                <Pressable onPress={() => void requestPermission()} style={styles.cameraButton}>
                  <Text style={styles.cameraButtonText}>{labels('enableCamera')}</Text>
                </Pressable>
                <Pressable onPress={() => setCameraOpen(false)} style={styles.cameraClose}>
                  <Text style={styles.cameraCloseText}>{labels('cancel')}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <CameraView ref={cameraRef} style={styles.flex} facing="back" />
                <View style={styles.cameraBar}>
                  <Pressable onPress={() => setCameraOpen(false)} style={styles.cameraButtonSmall}>
                    <Text style={styles.cameraButtonText}>{labels('cancel')}</Text>
                  </Pressable>
                  <Pressable onPress={() => void capturePhoto()} style={styles.captureButton} accessibilityLabel={labels('capture')}>
                    <Text style={styles.captureText}>●</Text>
                  </Pressable>
                  <View style={{ width: 72 }} />
                </View>
              </>
            )}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  headerHint: { color: '#8FE9E1', fontSize: 10 },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', textAlign: 'right' },
  closeBtn: { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  scrollContent: { padding: 14, paddingBottom: 28 },
  label: { fontSize: 11.5, fontWeight: '800', marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  bodyInput: { minHeight: 300, lineHeight: 26, fontSize: 14 },
  chips: { flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  attachmentCard: { borderWidth: 1, borderRadius: 16, padding: 12, marginTop: 14 },
  attachmentHeader: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  toolbar: { flexWrap: 'wrap', gap: 6 },
  toolButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  attachmentItem: { borderWidth: 1, borderRadius: 12, padding: 10, marginTop: 10 },
  attachmentItemHead: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  removeBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(198,40,40,0.12)' },
  previewImage: { width: '100%', height: 190, borderRadius: 10, marginTop: 8 },
  captionInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, marginTop: 8, minHeight: 56, textAlignVertical: 'top' },
  error: { color: '#B3261E', fontSize: 12, marginTop: 12, lineHeight: 20 },
  footer: { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 10, gap: 10 },
  footerCancel: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  footerSave: { flex: 1.4, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  cameraOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#000000', zIndex: 20 },
  cameraPermission: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  cameraPermissionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  cameraPermissionText: { color: '#C9DAEA', fontSize: 12, textAlign: 'center' },
  cameraButton: { backgroundColor: '#0A7F9E', borderRadius: 12, paddingHorizontal: 20, paddingVertical: 11 },
  cameraButtonSmall: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11 },
  cameraButtonText: { color: '#FFFFFF', fontWeight: '800' },
  cameraClose: { padding: 10 },
  cameraCloseText: { color: '#C9DAEA', fontWeight: '700' },
  cameraBar: { position: 'absolute', bottom: 30, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 },
  captureButton: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#0A7F9E', borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  captureText: { color: '#FFFFFF', fontSize: 30, lineHeight: 34 },
});
