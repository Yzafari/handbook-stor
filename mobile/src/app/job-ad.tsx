import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppScreen } from '../features/common/AppScreen';
import { createJobAd, type JobAdKind } from '../core/network/market';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';

type FieldName =
  | 'fullName'
  | 'age'
  | 'city'
  | 'education'
  | 'technicalCert'
  | 'workExperience'
  | 'description'
  | 'amount'
  | 'phone';

type FormValues = Record<FieldName, string>;

const INITIAL_VALUES: FormValues = {
  fullName: '',
  age: '',
  city: '',
  education: '',
  technicalCert: '',
  workExperience: '',
  description: '',
  amount: '',
  phone: '',
};

function toAsciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
}

export default function JobAdScreen() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const kind: JobAdKind = params.kind === 'CREDENTIAL_RENT' ? 'CREDENTIAL_RENT' : 'JOB_SEEKER';
  const isSeeker = kind === 'JOB_SEEKER';
  const { isDark, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fields = useMemo(
    () => [
      { name: 'fullName' as const, label: 'نام و نام خانوادگی', required: true, max: 120, numeric: false },
      { name: 'age' as const, label: 'سن', required: true, max: 3, numeric: true },
      { name: 'city' as const, label: 'شهر محل اقامت', required: true, max: 80, numeric: false },
      { name: 'education' as const, label: 'مدرک تحصیلی', required: true, max: 150, numeric: false },
      { name: 'technicalCert' as const, label: 'مدرک فنی (اختیاری)', required: false, max: 200, numeric: false },
      { name: 'workExperience' as const, label: 'سابقه شغلی', required: true, max: 500, numeric: false },
      { name: 'description' as const, label: 'توضیحات (اختیاری)', required: false, max: 2000, numeric: false },
      {
        name: 'amount' as const,
        label: isSeeker ? 'حداقل حقوق درخواستی (تومان)' : 'حداقل قیمت درخواستی (تومان)',
        required: true,
        max: 15,
        numeric: true,
      },
      { name: 'phone' as const, label: 'شماره تماس', required: true, max: 14, numeric: true },
    ],
    [isSeeker],
  );

  const validate = (form: FormValues) => {
    const nextErrors: Partial<Record<FieldName, string>> = {};

    for (const field of fields) {
      const value = form[field.name].trim();
      if (field.required && !value) {
        nextErrors[field.name] = 'تکمیل این فیلد الزامی است.';
        continue;
      }
      if (field.name === 'fullName' && value && value.length < 3) {
        nextErrors.fullName = 'نام و نام خانوادگی را کامل وارد کنید.';
      }
      if (field.name === 'age' && value) {
        const age = Number(toAsciiDigits(value));
        if (!Number.isInteger(age) || age < 15 || age > 85) {
          nextErrors.age = 'سن باید عددی بین ۱۵ تا ۸۵ باشد.';
        }
      }
      if (field.name === 'amount' && value) {
        const amount = Number(toAsciiDigits(value).replace(/[,\s]/g, ''));
        if (!Number.isFinite(amount) || amount <= 0) {
          nextErrors.amount = 'مبلغ را به تومان و به عدد وارد کنید.';
        }
      }
      if (field.name === 'phone' && value) {
        const phone = toAsciiDigits(value).replace(/[\s\-()]/g, '');
        if (!/^(\+?98|0)?9\d{9}$/.test(phone)) {
          nextErrors.phone = 'شماره تماس معتبر وارد کنید.';
        }
      }
    }

    return nextErrors;
  };

  const updateField = (name: FieldName, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (attemptedSubmit) {
      setErrors(validate({ ...values, [name]: value }));
    }
  };

  const submit = async () => {
    setAttemptedSubmit(true);
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || saving) return;

    setSaving(true);
    setFeedback(null);
    try {
      await createJobAd({
        kind,
        fullName: values.fullName.trim(),
        age: Number(toAsciiDigits(values.age.trim())),
        city: values.city.trim(),
        education: values.education.trim(),
        ...(values.technicalCert.trim() ? { technicalCert: values.technicalCert.trim() } : {}),
        workExperience: values.workExperience.trim(),
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
        ...(isSeeker
          ? { minSalary: Number(toAsciiDigits(values.amount.trim()).replace(/[,\s]/g, '')) }
          : { minPrice: Number(toAsciiDigits(values.amount.trim()).replace(/[,\s]/g, '')) }),
        phone: toAsciiDigits(values.phone.trim()).replace(/[\s\-()]/g, ''),
      });

      const successText =
        'آگهی شما ثبت شد. پس از تأیید ادمین یا سوپر ادمین در بخش آگهی های کاری نمایش داده می‌شود. شماره تماس شما در آگهی نمایش داده نمی‌شود و فقط برای مدیر قابل دیدن است.';
      if (Platform.OS === 'web') {
        // React Native Web has no Alert dialog, so show the result on the page.
        setFeedback({ type: 'success', text: successText });
        setValues(INITIAL_VALUES);
        setErrors({});
        setAttemptedSubmit(false);
      } else {
        Alert.alert('ثبت آگهی', successText, [{ text: 'باشه', onPress: () => router.back() }]);
      }
    } catch (error: unknown) {
      const message =
        typeof error === 'object' &&
        error !== null &&
        'response' in error &&
        typeof (error as { response?: { data?: { message?: string } } }).response?.data?.message === 'string'
          ? (error as { response: { data: { message: string } } }).response.data.message
          : 'ثبت آگهی ناموفق بود. دوباره تلاش کنید.';
      if (Platform.OS === 'web') {
        setFeedback({ type: 'error', text: message });
      } else {
        Alert.alert('خطا', message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen
      title={isSeeker ? 'درخواست کار' : 'اجاره مدرک و سابقه کار'}
      subtitle="آگهی پس از تأیید مدیر در صفحه اصلی نمایش داده می‌شود."
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        {fields.map((field) => {
          const error = attemptedSubmit ? errors[field.name] : undefined;
          return (
            <View key={field.name} style={styles.field}>
              <Text style={[styles.label, { color: ui.text, textAlign }]}>{field.label}</Text>
              <TextInput
                value={values[field.name]}
                onChangeText={(value) => updateField(field.name, value)}
                editable={!saving}
                multiline={field.name === 'workExperience' || field.name === 'description'}
                keyboardType={field.numeric ? 'number-pad' : 'default'}
                maxLength={field.max}
                textAlign={textAlign}
                textAlignVertical={field.name === 'workExperience' ? 'top' : 'center'}
                style={[
                  styles.input,
                  (field.name === 'workExperience' || field.name === 'description') && styles.multiline,
                  { backgroundColor: ui.surface, borderColor: error ? ui.danger : ui.border, color: ui.text },
                ]}
              />
              {field.name === 'phone' && (
                <Text style={[styles.hint, { color: ui.muted, textAlign }]}>
                  شماره تماس در آگهی نمایش داده نمی‌شود و فقط برای ادمین و سوپر ادمین قابل دیدن است.
                </Text>
              )}
              {!!error && (
                <Text style={[styles.fieldError, { textAlign }]} accessibilityRole="alert">
                  {error}
                </Text>
              )}
            </View>
          );
        })}

        {!!feedback && (
          <View
            accessibilityRole={feedback.type === 'error' ? 'alert' : undefined}
            style={[
              styles.feedback,
              feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
            ]}
          >
            <Text style={[styles.feedbackText, { textAlign }]}>{feedback.text}</Text>
          </View>
        )}

        <Pressable
          onPress={() => void submit()}
          disabled={saving}
          accessibilityRole="button"
          style={[styles.submitButton, { backgroundColor: ui.accent }, saving && styles.disabled]}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>ثبت آگهی</Text>
          )}
        </Pressable>
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 7 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  multiline: { minHeight: 100 },
  hint: { fontSize: 11, lineHeight: 18, marginTop: 5 },
  fieldError: { color: '#B3261E', fontSize: 12, marginTop: 5 },
  feedback: { borderRadius: 12, padding: 12, marginTop: 4, marginBottom: 10, borderWidth: 1 },
  feedbackSuccess: { backgroundColor: '#E7F7EF', borderColor: '#18A56A' },
  feedbackError: { backgroundColor: '#FDECEC', borderColor: '#B3261E' },
  feedbackText: { fontSize: 12, lineHeight: 20, color: '#1F2A44' },
  submitButton: { alignItems: 'center', borderRadius: 12, padding: 14, marginTop: 8 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
});
