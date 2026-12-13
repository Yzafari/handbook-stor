import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Send } from 'lucide-react-native';
import {
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
  toFaDigits,
  validateCommentInput,
} from '../safetyText';
import type { CommentInput } from '../safetyTypes';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  submitting: boolean;
  /** خطای سرویس که از والد می‌آید. */
  error: string;
  /** در صورت ثبت موفق true برگرداند تا فرم پاک شود. */
  onSubmit: (input: CommentInput) => Promise<boolean>;
};

/** فرم ثبت دیدگاه: نام اختیاری (حداکثر ۵۰ نویسه) و متن الزامی (حداکثر ۵۰۰ نویسه). */
export function CommentForm({ submitting, error, onSubmit }: Props) {
  const { ui, textAlign, rowDirection } = useSafetyTheme();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState('');

  const submit = async () => {
    const result = validateCommentInput({ authorName: name, text });
    if (!result.ok) {
      setLocalError(result.error);
      return;
    }
    setLocalError('');
    const saved = await onSubmit(result.value);
    if (saved) setText('');
  };

  const message = localError || error;

  return (
    <View style={styles.form}>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={MAX_NAME_LENGTH}
        placeholder="نام (اختیاری)"
        placeholderTextColor={ui.muted}
        accessibilityLabel="نام نویسنده دیدگاه"
        style={[styles.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
      />
      <TextInput
        value={text}
        onChangeText={(value) => {
          setText(value);
          if (localError) setLocalError('');
        }}
        multiline
        maxLength={MAX_TEXT_LENGTH}
        placeholder="دیدگاه خود را دربارهٔ این ویدیو بنویسید…"
        placeholderTextColor={ui.muted}
        accessibilityLabel="متن دیدگاه"
        style={[styles.input, styles.multiline, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
      />
      <View style={[styles.footer, { flexDirection: rowDirection }]}>
        <Text style={[styles.counter, { color: text.length >= MAX_TEXT_LENGTH ? ui.danger : ui.muted }]}>
          {toFaDigits(text.length)}/{toFaDigits(MAX_TEXT_LENGTH)}
        </Text>
        <Pressable
          onPress={() => {
            void submit();
          }}
          disabled={submitting}
          accessibilityRole="button"
          accessibilityLabel="ارسال دیدگاه"
          accessibilityState={{ disabled: submitting, busy: submitting }}
          style={({ pressed }) => [
            styles.submit,
            { backgroundColor: ui.accent, flexDirection: rowDirection },
            (pressed || submitting) && { opacity: 0.85 },
          ]}
        >
          {submitting ? <ActivityIndicator size="small" color="#04140E" /> : <Send size={15} color="#04140E" />}
          <Text style={styles.submitText}>{submitting ? 'در حال ارسال…' : 'ارسال دیدگاه'}</Text>
        </Pressable>
      </View>
      {message ? (
        <Text style={[styles.error, { color: ui.danger, textAlign }]} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 12.5 },
  multiline: { minHeight: 70, textAlignVertical: 'top' },
  footer: { alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  counter: { fontSize: 11 },
  submit: { alignItems: 'center', gap: 7, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  submitText: { color: '#04140E', fontSize: 12, fontWeight: '800' },
  error: { fontSize: 11, lineHeight: 17 },
});
