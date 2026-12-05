import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppScreen } from '../../features/common/AppScreen';
import { SELLER_TEXTS } from '../../features/market/sellerTexts';
import {
  getMyStoreApplications,
  submitStoreApplication,
  updateStoreApplication,
  type StoreApplicationInput,
} from '../../core/network/market';
import { useAuth } from '../../core/auth/AuthContext';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

type FieldName = keyof StoreApplicationInput;
type FormValues = Record<FieldName, string>;

const INITIAL_VALUES: FormValues = {
  name: '',
  managerName: '',
  phone: '',
  province: '',
  city: '',
  address: '',
  description: '',
  licenseNumber: '',
};

const REQUIRED_FIELDS: FieldName[] = [
  'name',
  'managerName',
  'phone',
  'province',
  'city',
  'address',
];

function toAsciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
}

export default function SellerApplyScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { isDark, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!user) {
      router.replace('/login');
    }
  }, [router, user]);

  useEffect(() => {
    if (!user || !id) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError('');

    getMyStoreApplications()
      .then((applications) => {
        if (cancelled) return;
        const application = applications.find((item) => item.id === id);
        if (!application) {
          setLoadError(SELLER_TEXTS.errorGeneric);
          return;
        }

        setValues({
          name: application.name,
          managerName: application.managerName ?? '',
          phone: application.phone ?? '',
          province: application.province ?? '',
          city: application.city ?? '',
          address: application.address ?? '',
          description: application.description ?? '',
          licenseNumber: application.licenseNumber ?? '',
        });
      })
      .catch(() => {
        if (!cancelled) setLoadError(SELLER_TEXTS.errorGeneric);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, user]);

  const fields = useMemo(
    () => [
      { name: 'name' as const, multiline: false, required: true, min: 2, max: 120 },
      { name: 'managerName' as const, multiline: false, required: true, min: 2, max: 120 },
      { name: 'phone' as const, multiline: false, required: true, min: 10, max: 15 },
      { name: 'province' as const, multiline: false, required: true, min: 2, max: 80 },
      { name: 'city' as const, multiline: false, required: true, min: 2, max: 80 },
      { name: 'address' as const, multiline: true, required: true, min: 5, max: 500 },
      { name: 'description' as const, multiline: true, required: false, min: 0, max: 1000 },
      { name: 'licenseNumber' as const, multiline: false, required: false, min: 0, max: 100 },
    ],
    []
  );

  const validate = (form: FormValues) => {
    const nextErrors: Partial<Record<FieldName, string>> = {};

    for (const field of fields) {
      const value = form[field.name].trim();
      if (field.required && !value) {
        nextErrors[field.name] = 'تکمیل این فیلد الزامی است.';
      } else if (value && value.length < field.min) {
        nextErrors[field.name] = `حداقل ${field.min} نویسه وارد کنید.`;
      } else if (value.length > field.max) {
        nextErrors[field.name] = `حداکثر ${field.max} نویسه مجاز است.`;
      }
    }

    const phone = toAsciiDigits(form.phone.trim());
    if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) {
      nextErrors.phone = 'شماره تماس معتبر وارد کنید.';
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
    if (Object.keys(nextErrors).length > 0 || !user || saving) return;

    const input: StoreApplicationInput = {
      name: values.name.trim(),
      managerName: values.managerName.trim(),
      phone: toAsciiDigits(values.phone.trim()),
      province: values.province.trim(),
      city: values.city.trim(),
      address: values.address.trim(),
      ...(values.description.trim() ? { description: values.description.trim() } : {}),
      ...(values.licenseNumber.trim() ? { licenseNumber: values.licenseNumber.trim() } : {}),
    };

    setSaving(true);
    try {
      if (id) {
        await updateStoreApplication(id, input);
      } else {
        await submitStoreApplication(input);
      }
      Alert.alert(SELLER_TEXTS.hubTitle, SELLER_TEXTS.success, [
        { text: 'باشه', onPress: () => router.replace('/market/seller') },
      ]);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'response' in error
          ? (error as { response?: { data?: { code?: string } } }).response?.data?.code
          : undefined;
      Alert.alert(
        SELLER_TEXTS.hubTitle,
        code === 'STORE_APPLICATION_EXISTS'
          ? SELLER_TEXTS.existsError
          : SELLER_TEXTS.errorGeneric
      );
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  if (loading) {
    return (
      <AppScreen title={id ? SELLER_TEXTS.editTitle : SELLER_TEXTS.applyTitle}>
        <ActivityIndicator size="large" color={ui.accent} style={styles.loader} />
      </AppScreen>
    );
  }

  return (
    <AppScreen title={id ? SELLER_TEXTS.editTitle : SELLER_TEXTS.applyTitle}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          {!!loadError && (
            <Text style={[styles.errorMessage, { color: ui.danger, textAlign }]}>
              {loadError}
            </Text>
          )}

          {fields.map((field) => {
            const label = SELLER_TEXTS.fields[field.name];
            const error = attemptedSubmit ? errors[field.name] : undefined;

            return (
              <View key={field.name} style={styles.field}>
                <Text style={[styles.label, { color: ui.text, textAlign }]}>
                  {label}
                </Text>
                <TextInput
                  value={values[field.name]}
                  onChangeText={(value) => updateField(field.name, value)}
                  editable={!saving && !loadError}
                  multiline={field.multiline}
                  maxLength={field.max}
                  textAlign={textAlign}
                  textAlignVertical={field.multiline ? 'top' : 'center'}
                  style={[
                    styles.input,
                    field.multiline && styles.multiline,
                    { backgroundColor: ui.surface, borderColor: error ? ui.danger : ui.border, color: ui.text },
                  ]}
                />
                {!!error && (
                  <Text style={[styles.fieldError, { textAlign }]} accessibilityRole="alert">
                    {error}
                  </Text>
                )}
              </View>
            );
          })}

          <Text style={[styles.docsNote, { color: ui.muted, textAlign }]}>
            {SELLER_TEXTS.docsNote}
          </Text>

          <Pressable
            onPress={() => void submit()}
            disabled={saving || Boolean(loadError)}
            accessibilityRole="button"
            style={[
              styles.submitButton,
              { backgroundColor: ui.accent },
              (saving || Boolean(loadError)) && styles.disabled,
            ]}
          >
            {saving ? (
              <Text style={styles.submitText}>{SELLER_TEXTS.saving}</Text>
            ) : (
              <Text style={styles.submitText}>{SELLER_TEXTS.submit}</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingBottom: 28,
  },
  loader: {
    marginTop: 36,
  },
  field: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 7,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  multiline: {
    minHeight: 100,
  },
  fieldError: {
    color: '#B3261E',
    fontSize: 12,
    marginTop: 5,
  },
  errorMessage: {
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  docsNote: {
    fontSize: 12,
    lineHeight: 19,
    marginVertical: 8,
  },
  submitButton: {
    alignItems: 'center',
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.6,
  },
});
