import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  FileDown,
  Play,
  Send,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react-native';
import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { readLocal, writeLocal } from '../features/common/localStore';
import { printToolReport } from '../features/technical-tools/services/pdfReport.service';
import {
  SAFETY_CHANNEL_LABELS,
  SAFETY_TOPIC_LABELS,
  detectSafetyTopic,
  pickSafetyMessage,
  type PickedSafetyMessage,
} from '../features/safety/safetyMessages';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi, photos } from '../core/theme/gridhandUi';

const PRINCIPLES = [
  { title: 'قطع کامل و مطمئن', text: 'منبع را از هر دو سو قطع کنید و امکان وصل مجدد را با قفل و برچسب از بین ببرید.' },
  { title: 'تأیید بی‌برقی', text: 'بی‌برقی را با آشکارساز ولتاژ سالم و آزمون‌شده در نقطهٔ کار تأیید کنید؛ به چراغ نشانگر تنها اعتماد نکنید.' },
  { title: 'ارت و اتصال کوتاه حفاظتی', text: 'پیش از کار، هادی‌ها را ارت و در صورت لزوم اتصال کوتاه کنید.' },
  { title: 'حفاظت از محدودهٔ کار', text: 'محدوده را با نرده، برچسب و حضور نفر دوم کنترل کنید.' },
  { title: 'تجهیزات حفاظت فردی', text: 'کلاه، دستکش عایق با کلاس متناسب، لباس ضدقوس و کفش عایق الزامی است.' },
];

const CHECKLIST = [
  'مجوز کار و هماهنگی با مرکز کنترل',
  'قطع و قفل منبع از همهٔ سوها',
  'تأیید بی‌برقی با دستگاه سالم',
  'ارت و اتصال کوتاه حفاظتی',
  'نصب حفاظ و علائم محدوده',
  'تجهیزات حفاظت فردی کامل',
];

type Broadcast = { id: string; text: string; recordNo: string; createdAt: string };

const toFa = (value: number) => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

export default function SafetyScreen() {
  const { user } = useAuth();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const owner = user?.id ?? 'guest';

  const [recordNo, setRecordNo] = useState('');
  const [description, setDescription] = useState('');
  const [picked, setPicked] = useState<PickedSafetyMessage | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [sentNotice, setSentNotice] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [playing, setPlaying] = useState(false);

  const progress = useRef(new Animated.Value(0)).current;
  const detectedTopic = useMemo(() => detectSafetyTopic(description), [description]);

  useEffect(() => {
    let active = true;
    readLocal<string[]>('safety-checklist', owner, []).then(value => { if (active) setChecked(value); }).catch(() => {});
    getSafetyMessages()
      .then(value => { if (active) setBroadcasts(value); })
      .catch(() => {});
    return () => { active = false; };
  }, [owner]);


  // One message per detected topic: typing more text inside the same topic
  // must not shuffle the message on every keystroke.
  useEffect(() => {
    if (!description.trim()) {
      setPicked(null);
      return;
    }
    setPicked(pickSafetyMessage(description));
  }, [detectedTopic, description.trim().length > 0]);

  useEffect(() => {
    progress.setValue(0);
    setPlaying(false);
  }, [picked?.message.id, progress]);

  useEffect(() => () => { Speech.stop(); }, []);

  const toggleCheck = (item: string) => {
    const next = checked.includes(item) ? checked.filter(value => value !== item) : [...checked, item];
    setChecked(next);
    void writeLocal('safety-checklist', owner, next).catch(() => {});
  };

  const rollMessage = () => {
    setPicked(pickSafetyMessage(description));
    Speech.stop();
    setSpeaking(false);
  };

  const speak = () => {
    if (!picked) return;
    Speech.stop();
    setSpeaking(true);
    Speech.speak(`${picked.message.title}. ${picked.message.text}`, {
      language: 'fa-IR',
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const stopSpeaking = () => {
    Speech.stop();
    setSpeaking(false);
  };

  const playPoster = () => {
    progress.setValue(0);
    setPlaying(true);
    Animated.timing(progress, { toValue: 1, duration: 9000, useNativeDriver: false }).start(() => {
      setPlaying(false);
    });
  };

  const sendBroadcast = () => {
    const text = broadcastText.trim();
    if (!text) {
      setSentNotice('متن پیام ایمنی را وارد کنید.');
      return;
    }

    void (async () => {
      setSubmitting(true);
      try {
        const entry: Broadcast = {
          id: `${Date.now()}`,
          text,
          recordNo: recordNo.trim(),
          createdAt: new Date().toISOString(),
        };
        const next = [entry, ...broadcasts].slice(0, 30);
        setBroadcasts(next);
        await writeLocal('safety-broadcasts', owner, next);
        setBroadcastText('');
        setSentNotice('پیام ایمنی ارسال شد.');
      } catch {
        setSentNotice('ارسال پیام ناموفق بود؛ اتصال شبکه را بررسی کنید.');
      } finally {
        setSubmitting(false);
      }
    })();
  };

  const exportPdf = async () => {
    try {
      await printToolReport({
        title: 'پیام‌ها و اصول ایمنی',
        subtitle: recordNo.trim() ? `شماره رکورد عملیات: ${recordNo.trim()}` : 'بدون شماره رکورد',
        sections: [
          {
            title: 'شناسنامه عملیات',
            rows: [
              { label: 'شماره رکورد عملیات', value: recordNo.trim() || '—' },
              { label: 'شرح عملیات', value: description.trim() || '—' },
              { label: 'موضوع تشخیص‌داده‌شده', value: SAFETY_TOPIC_LABELS[detectedTopic] },
            ],
          },
          {
            title: 'پیام ایمنی نمایش‌داده‌شده',
            rows: picked
              ? [
                  { label: 'نوع نمایش', value: SAFETY_CHANNEL_LABELS[picked.channel] },
                  { label: 'عنوان پیام', value: picked.message.title },
                  { label: 'متن پیام', value: picked.message.text },
                ]
              : [{ label: 'وضعیت', value: 'شرح عملیات وارد نشده است؛ پیامی انتخاب نشد.' }],
            note: 'پیام به‌صورت تصادفی از میان پیام‌های متناسب با شرح عملیات انتخاب شده است.',
          },
          {
            title: 'پنج قاعدهٔ کار ایمن',
            rows: PRINCIPLES.map(item => ({ label: item.title, value: item.text })),
          },
          {
            title: 'چک‌لیست پیش از شروع کار',
            rows: CHECKLIST.map(item => ({
              label: item,
              value: checked.includes(item) ? 'انجام شد' : 'انجام نشده',
              status: checked.includes(item) ? 'ok' : 'warn',
            })),
          },
          {
            title: 'پیام‌های ذخیره‌شده برای همکاران',
            rows: broadcasts.length
              ? broadcasts.slice(0, 5).map((item, index) => ({
                  label: `پیام ${index + 1}${item.recordNo ? ` · رکورد ${item.recordNo}` : ''}`,
                  value: item.text,
                }))
              : [{ label: 'وضعیت', value: 'پیامی ذخیره نشده است.' }],
            note: 'این پیام‌ها فقط روی همین گوشی ذخیره می‌شوند و هنوز به همکاران ارسال نشده‌اند.',
          },
        ],
        notes: ['ایمنی بر سرعت اولویت دارد؛ در تردید کار را متوقف کنید و با مسئول ایمنی هماهنگ کنید.'],
      });
    } catch (error) {
      Alert.alert(
        'خطا در ساخت گزارش',
        error instanceof Error ? error.message : 'ساخت فایل PDF ناموفق بود.'
      );
    }
  };

  return (
    <AppScreen title="پیام‌ها و اصول ایمنی" subtitle="قواعد کار ایمن و چک‌لیست پیش از عملیات">
      <View style={[styles.banner, { backgroundColor: ui.dangerSoft, flexDirection: rowDirection }]}>
        <AlertTriangle size={20} color={ui.danger} />
        <Text style={{ flex: 1, color: ui.danger, fontSize: 11, lineHeight: 19, textAlign }}>
          ایمنی بر سرعت اولویت دارد. در تردید، کار را متوقف کنید و با مسئول ایمنی هماهنگ کنید.
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border, marginTop: 12 }]}>
        <Text style={[styles.fieldLabel, { color: ui.text, textAlign }]}>شماره رکورد عملیات</Text>
        <TextInput
          value={recordNo}
          onChangeText={setRecordNo}
          placeholder="مثلاً ۱۴۰۴/۱۲/۰۰۰۱"
          placeholderTextColor={ui.muted}
          style={[styles.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
          accessibilityLabel="شماره رکورد عملیات"
        />

        <Text style={[styles.fieldLabel, { color: ui.text, textAlign, marginTop: 12 }]}>شرح عملیات</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="نوع عملیات را بنویسید؛ مثلاً «تعویض مقره روی پایه فشار متوسط»"
          placeholderTextColor={ui.muted}
          style={[
            styles.input,
            styles.multiline,
            { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign },
          ]}
          accessibilityLabel="شرح عملیات"
        />
        <Text style={[styles.hint, { color: ui.muted, textAlign }]}>
          موضوع پیام ایمنی به‌صورت خودکار از نوشتار شرح عملیات تشخیص داده می‌شود: {SAFETY_TOPIC_LABELS[detectedTopic]}
        </Text>
      </View>

      <Pressable
        onPress={() => { void exportPdf(); }}
        accessibilityRole="button"
        accessibilityLabel="دریافت گزارش PDF ایمنی"
        style={({ pressed }) => [styles.pdfButton, { backgroundColor: ui.blue }, pressed && { opacity: 0.85 }]}
      >
        <FileDown size={16} color="#FFFFFF" />
        <Text style={styles.pdfButtonText}>پرینت / دریافت PDF این صفحه</Text>
      </Pressable>

      <Text style={[styles.section, { color: ui.text, textAlign }]}>پنج قاعدهٔ کار ایمن</Text>
      {PRINCIPLES.map((item, index) => (
        <View key={item.title} style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <View style={[styles.head, { flexDirection: rowDirection }]}>
            <View style={[styles.number, { backgroundColor: ui.accentSoft }]}>
              <Text style={{ color: ui.accent, fontWeight: '800', fontSize: 12 }}>{toFa(index + 1)}</Text>
            </View>
            <Text style={[styles.title, { color: ui.text, textAlign }]}>{item.title}</Text>
          </View>
          <Text style={[styles.text, { color: ui.muted, textAlign }]}>{item.text}</Text>
        </View>
      ))}

      <Text style={[styles.section, { color: ui.text, textAlign }]}>پیام ایمنی متناسب با شرح عملیات</Text>
      {picked ? (
        <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <View style={[styles.head, { flexDirection: rowDirection }]}>
            <ShieldCheck size={17} color={ui.accent} />
            <Text style={[styles.title, { color: ui.text, textAlign }]}>{picked.message.title}</Text>
          </View>

          <View style={[styles.badges, { flexDirection: rowDirection }]}>
            <View style={[styles.badge, { backgroundColor: ui.accentSoft }]}>
              <Text style={[styles.badgeText, { color: ui.accent }]}>{SAFETY_TOPIC_LABELS[picked.topic]}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: ui.surfaceAlt }]}>
              <Text style={[styles.badgeText, { color: ui.blue }]}>{SAFETY_CHANNEL_LABELS[picked.channel]}</Text>
            </View>
          </View>

          <Text style={[styles.text, { color: ui.muted, textAlign, marginBottom: 8 }]}>{picked.message.text}</Text>

          {picked.channel === 'audio' ? (
            <Pressable
              onPress={speaking ? stopSpeaking : speak}
              accessibilityRole="button"
              accessibilityLabel={speaking ? 'توقف پخش صدا' : 'پخش صدا'}
              style={[styles.inlineButton, { backgroundColor: ui.blue }]}
            >
              {speaking ? <Square size={14} color="#FFFFFF" /> : <Volume2 size={16} color="#FFFFFF" />}
              <Text style={styles.inlineButtonText}>
                {speaking ? 'توقف پخش صدا' : 'پخش صوتی پیام ایمنی'}
              </Text>
            </Pressable>
          ) : null}

          {picked.channel === 'poster' ? (
            <View style={styles.posterWrap}>
              <ImageBackground
                source={photos.safety ?? undefined}
                resizeMode="cover"
                style={styles.poster}
                imageStyle={styles.posterImage}
              >
                <View style={styles.posterOverlay}>
                  <Pressable
                    onPress={playing ? undefined : playPoster}
                    accessibilityRole="button"
                    accessibilityLabel="پخش پیام تصویری"
                    style={[styles.playButton, { backgroundColor: ui.accent }]}
                  >
                    <Play size={18} color="#04140E" />
                  </Pressable>
                  <Text style={styles.posterText} numberOfLines={2}>{picked.message.title}</Text>
                  <View style={styles.progressTrack}>
                    <Animated.View
                      style={[
                        styles.progressFill,
                        {
                          width: progress.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0%', '100%'],
                          }),
                        },
                      ]}
                    />
                  </View>
                </View>
              </ImageBackground>
              <Text style={[styles.hint, { color: ui.muted, textAlign, marginTop: 4 }]}>
                این نما پوستر متحرک پیام است؛ فایل ویدیویی در برنامه وجود ندارد.
              </Text>
            </View>
          ) : null}

          <Pressable
            onPress={rollMessage}
            accessibilityRole="button"
            accessibilityLabel="نمایش پیام ایمنی دیگر"
            style={styles.rollButton}
          >
            <Text style={[styles.hint, { color: ui.blue, textAlign }]}>نمایش پیام ایمنی تصادفی دیگر</Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <Text style={[styles.text, { color: ui.muted, textAlign }]}>
            برای دیدن پیام ایمنی متناسب، ابتدا شرح عملیات را در کادر بالا وارد کنید.
          </Text>
        </View>
      )}

      <Text style={[styles.section, { color: ui.text, textAlign }]}>چک‌لیست پیش از شروع کار</Text>
      <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
        {CHECKLIST.map(item => {
          const done = checked.includes(item);
          return (
            <Pressable key={item} onPress={() => toggleCheck(item)}
              style={[styles.checkRow, { flexDirection: rowDirection, borderTopColor: ui.border }]}
              accessibilityRole="checkbox" accessibilityState={{ checked: done }}>
              {done ? <CheckCircle2 size={18} color={ui.accent} /> : <Circle size={18} color={ui.muted} />}
              <Text style={[styles.checkText, { color: done ? ui.accent : ui.text, textAlign }]}>{item}</Text>
            </Pressable>
          );
        })}
        <Text style={[styles.hint, { color: ui.muted, textAlign }]}>وضعیت چک‌لیست روی همین گوشی ذخیره می‌شود.</Text>
      </View>

      <View style={[styles.square, { backgroundColor: ui.surface, borderColor: ui.accent }]}>
        <Text style={[styles.squareTitle, { color: ui.text }]}>
          همین الان یک پیام ایمنی برای همکارانت در سایر نقاط کشور بفرست
        </Text>
        <TextInput
          value={broadcastText}
          onChangeText={setBroadcastText}
          multiline
          placeholder="پیام ایمنی کوتاه خودتان را بنویسید…"
          placeholderTextColor={ui.muted}
          style={[styles.squareInput, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
          accessibilityLabel="متن پیام ایمنی برای همکاران"
        />
        <Pressable
          onPress={sendBroadcast}
          disabled={submitting}
          accessibilityRole="button"
          accessibilityLabel="ارسال پیام ایمنی به سرور"
          accessibilityState={{ disabled: submitting, busy: submitting }}
          style={({ pressed }) => [
            styles.sendButton,
            { backgroundColor: ui.accent },
            (pressed || submitting) && { opacity: 0.85 },
          ]}
        >
          <Send size={16} color="#04140E" />
          <Text style={styles.sendText}>{submitting ? 'در حال ارسال…' : 'ارسال پیام ایمنی'}</Text>
        </Pressable>
        <Text style={[styles.squareFootnote, { color: ui.muted }]}>
          {sentNotice || `ذخیره‌شده روی همین گوشی: ${toFa(broadcasts.length)} پیام`}
        </Text>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  banner: { alignItems: 'center', gap: 10, borderRadius: 14, padding: 12 },
  section: { fontSize: 15, fontWeight: '800', marginTop: 18, marginBottom: 9 },
  card: { borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 9 },
  head: { alignItems: 'center', gap: 9, marginBottom: 6 },
  number: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 20 },
  text: { fontSize: 11.5, lineHeight: 20 },
  checkRow: { alignItems: 'center', gap: 9, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth },
  checkText: { flex: 1, fontSize: 12, fontWeight: '600' },
  hint: { fontSize: 10, marginTop: 8, lineHeight: 17 },
  fieldLabel: { fontSize: 12, fontWeight: '800', marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, textAlign: 'left' },
  multiline: { minHeight: 74, textAlignVertical: 'top' },
  pdfButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, paddingVertical: 12, marginTop: 4 },
  pdfButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  badges: { alignItems: 'center', gap: 7, marginBottom: 8, flexWrap: 'wrap' },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  inlineButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 11, paddingVertical: 10, marginTop: 4 },
  inlineButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  posterWrap: { marginTop: 4, borderRadius: 14, overflow: 'hidden' },
  poster: { height: 150, justifyContent: 'flex-end' },
  posterImage: { borderRadius: 14 },
  posterOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(4,18,31,0.55)', padding: 12, gap: 8 },
  playButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  posterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: '#18D68C' },
  rollButton: { paddingVertical: 6 },
  square: { aspectRatio: 1, borderWidth: 2, borderRadius: 22, padding: 14, marginTop: 18, marginBottom: 6, gap: 9 },
  squareTitle: { fontSize: 13.5, fontWeight: '800', lineHeight: 21, textAlign: 'center' },
  squareInput: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 10, fontSize: 12, textAlignVertical: 'top' },
  sendButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 13, paddingVertical: 11 },
  sendText: { color: '#04140E', fontSize: 13, fontWeight: '800' },
  squareFootnote: { fontSize: 9.5, textAlign: 'center', lineHeight: 15 },
});
