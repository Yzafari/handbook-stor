import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FileDown, ShieldCheck } from 'lucide-react-native';
import { readLocal, writeLocal } from '../../common/localStore';
import { printSafetySheet } from '../printSafetySheet';
import { SAFETY_CHECKLIST, SAFETY_RULES, SAFETY_TITLES } from '../safetyContent';
import { getSafetyMessage, type SafetyAdvice } from '../safetyMessageService';
import { buildSafetyPrintHtml } from '../safetyPrintHtml';
import { toFaDigits } from '../safetyText';
import { useSafetyTheme } from '../useSafetyTheme';
import { SafetyChecklist } from './SafetyChecklist';

type Props = {
  /** شناسهٔ کاربر برای کلید ذخیرهٔ چک‌لیست. */
  owner: string;
  /** مقادیر اولیه از route/query؛ در نبودشان کاربر دستی وارد می‌کند. */
  initialRecordNo?: string;
  initialDescription?: string;
};

const CHECKLIST_AREA = 'safety-checklist';

/**
 * محتوای تب اصلی، به همین ترتیب: شماره رکورد عملیات، شرح عملیات، دکمهٔ پرینت/PDF،
 * پنج قاعده کار ایمن، پیام ایمنی متناسب با شرح عملیات و چک‌لیست پیش از شروع کار.
 */
export function SafetyInfoPanel({ owner, initialRecordNo = '', initialDescription = '' }: Props) {
  const { ui, textAlign, rowDirection } = useSafetyTheme();

  const [recordNo, setRecordNo] = useState(initialRecordNo);
  const [description, setDescription] = useState(initialDescription);
  const [advice, setAdvice] = useState<SafetyAdvice | null>(null);
  const [adviceLoading, setAdviceLoading] = useState(false);

  const [checked, setChecked] = useState<string[]>([]);
  const [checklistLoading, setChecklistLoading] = useState(true);
  const [checklistError, setChecklistError] = useState('');

  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');

  useEffect(() => {
    let active = true;
    // مکث کوتاه تا با هر حرف یک درخواست تازه به سرویس پیام ایمنی نرود.
    const timer = setTimeout(() => {
      setAdviceLoading(true);
      getSafetyMessage(description)
        .then((result) => {
          if (active) setAdvice(result);
        })
        .catch(() => {
          if (active) setAdvice(null);
        })
        .finally(() => {
          if (active) setAdviceLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [description]);

  useEffect(() => {
    let active = true;
    readLocal<string[]>(CHECKLIST_AREA, owner, [])
      .then((value) => {
        if (active) setChecked(Array.isArray(value) ? value : []);
      })
      .catch(() => {
        if (active) setChecked([]);
      })
      .finally(() => {
        if (active) setChecklistLoading(false);
      });

    return () => {
      active = false;
    };
  }, [owner]);

  const saveChecklist = (next: string[]) => {
    setChecked(next);
    setChecklistError('');
    void writeLocal(CHECKLIST_AREA, owner, next).catch(() =>
      setChecklistError('ذخیرهٔ وضعیت چک‌لیست انجام نشد.')
    );
  };

  const toggleCheck = (item: string) => {
    saveChecklist(checked.includes(item) ? checked.filter((value) => value !== item) : [...checked, item]);
  };

  const print = async () => {
    setPrinting(true);
    setPrintError('');
    try {
      const html = buildSafetyPrintHtml({
        recordNo,
        description,
        advice,
        rules: SAFETY_RULES,
        checklist: SAFETY_CHECKLIST.map((label) => ({ label, done: checked.includes(label) })),
        printedAt: new Date().toISOString(),
      });
      await printSafetySheet(html);
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'چاپ برگه انجام نشد.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <View>
      <Text style={[styles.label, { color: ui.text, textAlign }]}>{SAFETY_TITLES.recordNo}</Text>
      <TextInput
        value={recordNo}
        onChangeText={setRecordNo}
        placeholder="مثلاً ۱۴۰۴/۱۲/۰۰۰۱"
        placeholderTextColor={ui.muted}
        accessibilityLabel={SAFETY_TITLES.recordNo}
        style={[styles.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
      />
      {!recordNo.trim() ? (
        <Text style={[styles.hint, { color: ui.muted, textAlign }]}>
          شماره رکورد ثبت نشده است؛ می‌توانید آن را دستی وارد کنید.
        </Text>
      ) : null}

      <Text style={[styles.label, { color: ui.text, textAlign, marginTop: 12 }]}>{SAFETY_TITLES.description}</Text>
      <TextInput
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder="نوع عملیات را بنویسید؛ مثلاً «تعویض مقره روی پایه فشار متوسط»"
        placeholderTextColor={ui.muted}
        accessibilityLabel={SAFETY_TITLES.description}
        style={[
          styles.input,
          styles.multiline,
          { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign },
        ]}
      />

      <Pressable
        onPress={() => {
          void print();
        }}
        disabled={printing}
        accessibilityRole="button"
        accessibilityLabel="پرینت یا دریافت PDF برگهٔ ایمنی"
        accessibilityState={{ disabled: printing, busy: printing }}
        style={({ pressed }) => [
          styles.printButton,
          { backgroundColor: ui.blue, flexDirection: rowDirection },
          (pressed || printing) && { opacity: 0.85 },
        ]}
      >
        {printing ? <ActivityIndicator size="small" color="#FFFFFF" /> : <FileDown size={16} color="#FFFFFF" />}
        <Text style={styles.printButtonText}>{printing ? 'در حال آماده‌سازی…' : SAFETY_TITLES.print}</Text>
      </Pressable>
      {printError ? (
        <Text style={[styles.error, { color: ui.danger, textAlign }]} accessibilityLiveRegion="polite">
          {printError}
        </Text>
      ) : null}

      <Text style={[styles.section, { color: ui.text, textAlign }]}>{SAFETY_TITLES.rules}</Text>
      {SAFETY_RULES.map((rule, index) => (
        <View key={rule.title} style={[styles.card, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
          <View style={[styles.cardHead, { flexDirection: rowDirection }]}>
            <View style={[styles.number, { backgroundColor: ui.accentSoft }]}>
              <Text style={[styles.numberText, { color: ui.accent }]}>{toFaDigits(index + 1)}</Text>
            </View>
            <Text style={[styles.cardTitle, { color: ui.text, textAlign }]}>{rule.title}</Text>
          </View>
          <Text style={[styles.cardText, { color: ui.muted, textAlign }]}>{rule.text}</Text>
        </View>
      ))}

      <Text style={[styles.section, { color: ui.text, textAlign }]}>{SAFETY_TITLES.advice}</Text>
      {adviceLoading && description.trim() ? (
        <View style={[styles.card, styles.loading, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
          <ActivityIndicator color={ui.accent} />
          <Text style={[styles.hint, { color: ui.muted, textAlign }]}>در حال تشخیص موضوع ایمنی…</Text>
        </View>
      ) : advice ? (
        <View style={[styles.card, { backgroundColor: ui.accentSoft, borderColor: ui.accent }]}>
          <View style={[styles.cardHead, { flexDirection: rowDirection }]}>
            <ShieldCheck size={17} color={ui.accent} />
            <Text style={[styles.cardTitle, { color: ui.text, textAlign }]}>{advice.title}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: ui.surface }]}>
            <Text style={[styles.badgeText, { color: ui.accent }]}>{advice.topicLabel}</Text>
          </View>
          <Text style={[styles.adviceText, { color: ui.text, textAlign }]}>{advice.text}</Text>
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
          <Text style={[styles.cardText, { color: ui.muted, textAlign }]}>
            برای دیدن پیام ایمنی متناسب، شرح عملیات را در کادر بالا وارد کنید.
          </Text>
        </View>
      )}

      <Text style={[styles.section, { color: ui.text, textAlign }]}>{SAFETY_TITLES.checklist}</Text>
      <SafetyChecklist
        items={SAFETY_CHECKLIST}
        checked={checked}
        loading={checklistLoading}
        error={checklistError}
        onToggle={toggleCheck}
        onReset={() => saveChecklist([])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '800', marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, textAlign: 'left' },
  multiline: { minHeight: 74, textAlignVertical: 'top' },
  hint: { fontSize: 10.5, lineHeight: 17, marginTop: 6 },
  error: { fontSize: 11, lineHeight: 17, marginTop: 8 },
  printButton: { alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, paddingVertical: 12, marginTop: 14 },
  printButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  section: { fontSize: 13.5, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 8 },
  loading: { alignItems: 'center', gap: 6, paddingVertical: 18 },
  cardHead: { alignItems: 'center', gap: 9, marginBottom: 6 },
  number: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 12, fontWeight: '800' },
  cardTitle: { flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 20 },
  cardText: { fontSize: 11.5, lineHeight: 20 },
  badge: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 8 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  adviceText: { fontSize: 12, lineHeight: 21 },
});
