import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { MapPin, Paperclip, RotateCcw, Send, User, X } from 'lucide-react-native';
import { useSafetyService } from '../SafetyServiceProvider';
import { SAFETY_TITLES } from '../safetyContent';
import {
  formatRelativeTime,
  MAX_LOCATION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
  toFaDigits,
  validateMessageInput,
} from '../safetyText';
import type { SafetyMessage } from '../safetyTypes';
import { useSafetyTheme } from '../useSafetyTheme';
import {
  listMySafetyMessages,
  saveSafetyMessageRecord,
  sendSafetyMessageToBale,
  type MySafetyMessage,
  type SafetyVideoAttachment,
} from '../baleMessageApi';
import { SafetyAccordion } from './SafetyAccordion';
import { SafetyToast } from './SafetyToast';

type Toast = { id: number; message: string; tone: 'success' | 'error' };

/**
 * تب وسط‌چین ارسال پیام ایمنی برای همکاران سایر نقاط کشور.
 *
 * کاربر فقط فرم را پر می‌کند. پیام از سرور و با ربات بله به صورت PV برای اکانت ما
 * ارسال می‌شود؛ هیچ لینکی به بله باز نمی‌شود. پس از ارسال موفق، فرم پاک می‌شود.
 */
export function SendSafetyMessageTab() {
  const service = useSafetyService();
  const { ui, textAlign, rowDirection } = useSafetyTheme();

  const [messages, setMessages] = useState<MySafetyMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [text, setText] = useState('');
  const [video, setVideo] = useState<SafetyVideoAttachment | null>(null);
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError('');
    listMySafetyMessages()
      .then(setMessages)
      .catch(async () => {
        try {
          const local = await service.listMessages();
          setMessages(local.map((item) => ({ ...item, id: item.id })));
        } catch {
          setLoadError('دریافت پیام‌های همکاران انجام نشد.');
        }
      })
      .finally(() => setLoading(false));
  }, [service]);

  useEffect(() => {
    load();
  }, [load]);

  const pickVideo = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'video/*',
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setVideo({
        uri: asset.uri,
        name: asset.name || 'safety-video.mp4',
        type: asset.mimeType || 'video/mp4',
      });
    } catch {
      setToast({ id: Date.now(), message: 'انتخاب ویدیو انجام نشد.', tone: 'error' });
    }
  };

  const send = async () => {
    const result = validateMessageInput({ authorName: name, location, text });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setSending(true);
    setFormError('');
    try {
      // پیام از سرور به بله می‌رود؛ توکن ربات هرگز در اپلیکیشن نیست.
      await sendSafetyMessageToBale({
        authorName: result.value.authorName,
        location: result.value.location,
        text: result.value.text,
        video,
      });
      // ثبت روی سرور مشترک تا وب و موبایل هر دو همان فهرست را ببینند؛
      // نسخهٔ محلی فقط پشتیبان آفلاین است.
      const saved = await saveSafetyMessageRecord({
        text: result.value.text,
        location: result.value.location,
      }).catch(() => null);
      if (saved) {
        setMessages((current) => [saved, ...current]);
      }
      await service
        .sendMessage(result.value)
        .then((message) => {
          if (!saved) setMessages((current) => [message, ...current]);
        })
        .catch(() => {});

      setName('');
      setLocation('');
      setText('');
      setVideo(null);
      setToast({
        id: Date.now(),
        message: video ? 'ویدیو و متن شما ارسال شد.' : 'پیام شما با موفقیت به دست ما رسید.',
        tone: 'success',
      });
    } catch (error: any) {
      const message =
        error?.response?.data?.error?.message ||
        error?.response?.data?.message ||
        error?.message ||
        'ارسال انجام نشد';
      setToast({ id: Date.now(), message: String(message), tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.wrapper}>
      <SafetyAccordion
        title={SAFETY_TITLES.sendTab}
        subtitle="پیام شما به صورت خصوصی برای تیم ایمنی فرستاده می‌شود."
        centered
        accent
      >
        <View style={styles.form}>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={MAX_NAME_LENGTH}
            placeholder="نام (اختیاری)"
            placeholderTextColor={ui.muted}
            accessibilityLabel="نام فرستنده پیام"
            style={[styles.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
          />
          <TextInput
            value={location}
            onChangeText={setLocation}
            maxLength={MAX_LOCATION_LENGTH}
            placeholder="محل یا استان (اختیاری)"
            placeholderTextColor={ui.muted}
            accessibilityLabel="محل یا استان فرستنده پیام"
            style={[styles.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
          />
          <TextInput
            value={text}
            onChangeText={(value) => {
              setText(value);
              if (formError) setFormError('');
            }}
            multiline
            maxLength={MAX_TEXT_LENGTH}
            placeholder="پیام ایمنی کوتاه خود را برای همکاران بنویسید…"
            placeholderTextColor={ui.muted}
            accessibilityLabel="متن پیام ایمنی"
            style={[
              styles.input,
              styles.multiline,
              { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign },
            ]}
          />

          {video ? (
            <View style={[styles.videoRow, { borderColor: ui.border, backgroundColor: ui.surfaceAlt, flexDirection: rowDirection }]}>
              <Paperclip size={14} color={ui.blue} />
              <Text numberOfLines={1} style={[styles.videoName, { color: ui.text }]}>
                {video.name}
              </Text>
              <Pressable
                onPress={() => setVideo(null)}
                disabled={sending}
                accessibilityRole="button"
                accessibilityLabel="حذف ویدیوی انتخاب‌شده"
                hitSlop={8}
              >
                <X size={14} color={ui.muted} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                void pickVideo();
              }}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel="افزودن ویدیو به پیام ایمنی"
              style={[styles.attach, { borderColor: ui.border }]}
            >
              <Paperclip size={14} color={ui.blue} />
              <Text style={[styles.attachText, { color: ui.blue }]}>افزودن ویدیو (اختیاری)</Text>
            </Pressable>
          )}

          <View style={[styles.footer, { flexDirection: rowDirection }]}>
            <Text style={[styles.counter, { color: text.length >= MAX_TEXT_LENGTH ? ui.danger : ui.muted }]}>
              {toFaDigits(text.length)}/{toFaDigits(MAX_TEXT_LENGTH)}
            </Text>
            <Pressable
              onPress={() => {
                void send();
              }}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel="ارسال پیام ایمنی برای همکاران"
              accessibilityState={{ disabled: sending, busy: sending }}
              style={({ pressed }) => [
                styles.submit,
                { backgroundColor: ui.accent, flexDirection: rowDirection },
                (pressed || sending) && { opacity: 0.85 },
              ]}
            >
              {sending ? <ActivityIndicator size="small" color="#04140E" /> : <Send size={15} color="#04140E" />}
              <Text style={styles.submitText}>{sending ? 'در حال ارسال…' : 'ارسال پیام'}</Text>
            </Pressable>
          </View>
          {formError ? (
            <Text style={[styles.error, { color: ui.danger, textAlign }]} accessibilityLiveRegion="polite">
              {formError}
            </Text>
          ) : null}
        </View>

        {toast ? <SafetyToast key={toast.id} message={toast.message} tone={toast.tone} /> : null}

        <View style={[styles.divider, { backgroundColor: ui.border }]} />

        <Text style={[styles.listTitle, { color: ui.text }]}>پیام‌های اخیر شما</Text>
        {loading ? (
          <View style={styles.state}>
            <ActivityIndicator color={ui.accent} />
            <Text style={[styles.stateText, { color: ui.muted }]}>در حال دریافت پیام‌ها…</Text>
          </View>
        ) : loadError ? (
          <View style={styles.state}>
            <Text style={[styles.stateText, { color: ui.danger }]}>{loadError}</Text>
            <Pressable
              onPress={load}
              accessibilityRole="button"
              accessibilityLabel="تلاش دوباره برای دریافت پیام‌ها"
              style={[styles.retry, { borderColor: ui.border }]}
            >
              <RotateCcw size={14} color={ui.blue} />
              <Text style={[styles.retryText, { color: ui.blue }]}>تلاش دوباره</Text>
            </Pressable>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.state}>
            <Text style={[styles.stateText, { color: ui.muted }]}>
              هنوز پیامی نفرستاده‌اید. اولین پیام را شما بفرستید.
            </Text>
          </View>
        ) : (
          messages.map((message) => (
            <View key={message.id} style={[styles.item, { borderTopColor: ui.border }]}>
              <View style={[styles.itemMeta, { flexDirection: rowDirection }]}>
                <User size={13} color={ui.muted} />
                <Text style={[styles.author, { color: ui.text }]}>{message.authorName || 'همکار ناشناس'}</Text>
                {message.location ? (
                  <>
                    <MapPin size={13} color={ui.muted} />
                    <Text style={[styles.location, { color: ui.muted }]}>{message.location}</Text>
                  </>
                ) : null}
                <Text style={[styles.time, { color: ui.muted }]}>{formatRelativeTime(message.createdAt)}</Text>
              </View>
              <Text style={[styles.body, { color: ui.text, textAlign }]}>{message.text}</Text>
            </View>
          ))
        )}
      </SafetyAccordion>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', maxWidth: 560, alignSelf: 'center', marginTop: 16 },
  form: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 12.5 },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  videoRow: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  videoName: { flex: 1, fontSize: 11.5 },
  attach: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7 },
  attachText: { fontSize: 11.5, fontWeight: '700' },
  footer: { alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  counter: { fontSize: 11 },
  submit: { alignItems: 'center', gap: 7, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 9 },
  submitText: { color: '#04140E', fontSize: 12.5, fontWeight: '800' },
  error: { fontSize: 11, lineHeight: 17 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
  listTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  state: { alignItems: 'center', gap: 8, paddingVertical: 14 },
  stateText: { fontSize: 12, lineHeight: 19, textAlign: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: '700' },
  item: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 9, gap: 4 },
  itemMeta: { alignItems: 'center', gap: 6 },
  author: { fontSize: 12, fontWeight: '800' },
  location: { fontSize: 11 },
  time: { flex: 1, fontSize: 10.5, textAlign: 'left' },
  body: { fontSize: 12, lineHeight: 19 },
});
