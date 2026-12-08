import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { AppScreen, Card } from '../../features/common/AppScreen';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi, type Ui } from '../../core/theme/gridhandUi';
import { MARKET_TEXTS } from '../../features/market/texts';
import {
  createPurchaseRequest,
  getMarketTerms,
  type MarketTerms,
} from '../../core/network/market';

type FormState = {
  phone: string;
  province: string;
  city: string;
  address: string;
  companyName: string;
  note: string;
};

type FormErrors = Partial<Record<keyof FormState | 'acceptTerms', string>>;

const EMPTY_FORM: FormState = {
  phone: '',
  province: '',
  city: '',
  address: '',
  companyName: '',
  note: '',
};

const PHONE_PATTERN = /^\+?[0-9۰-۹\s-]{7,15}$/;

const validate = (form: FormState, acceptTerms: boolean): FormErrors => {
  const errors: FormErrors = {};
  const phone = form.phone.trim();

  if (!phone) errors.phone = 'شماره تماس را وارد کنید';
  else if (!PHONE_PATTERN.test(phone)) errors.phone = 'شماره تماس معتبر نیست';
  if (!form.province.trim()) errors.province = 'استان را وارد کنید';
  if (!form.city.trim()) errors.city = 'شهر را وارد کنید';
  if (!form.address.trim()) errors.address = 'آدرس را وارد کنید';
  if (!acceptTerms) errors.acceptTerms = 'پذیرش شرایط معامله الزامی است';

  return errors;
};

const buildNote = (form: FormState): string =>
  [
    `شماره تماس: ${form.phone.trim()}`,
    form.companyName.trim() ? `نام شرکت: ${form.companyName.trim()}` : null,
    `استان: ${form.province.trim()}`,
    `شهر: ${form.city.trim()}`,
    `آدرس: ${form.address.trim()}`,
    form.note.trim() ? `توضیحات: ${form.note.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');

type Styles = ReturnType<typeof createStyles>;

function Field({
  label,
  error,
  s,
  ...inputProps
}: { label: string; error?: string; s: Styles } & TextInputProps) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <TextInput
        {...inputProps}
        style={[s.input, !!error && s.inputError, inputProps.multiline && s.inputMultiline]}
        placeholderTextColor={s.placeholder.color}
      />
      {!!error && <Text style={s.error}>{error}</Text>}
    </View>
  );
}

export default function CheckoutScreen() {
  const router = useRouter();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const s = React.useMemo(
    () => createStyles(ui, rowDirection, textAlign),
    [ui, rowDirection, textAlign]
  );

  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [terms, setTerms] = React.useState<MarketTerms | null>(null);
  const [termsLoading, setTermsLoading] = React.useState(true);
  const [termsError, setTermsError] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const loadTerms = React.useCallback(async () => {
    setTermsError(false);
    setTermsLoading(true);
    try {
      setTerms(await getMarketTerms());
    } catch {
      setTermsError(true);
    } finally {
      setTermsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadTerms();
  }, [loadTerms]);

  const setField = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const toggleTerms = () => {
    setAcceptTerms((prev) => !prev);
    setErrors((prev) => ({ ...prev, acceptTerms: undefined }));
  };

  const submit = async () => {
    const validationErrors = validate(form, acceptTerms);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSubmitting(true);
    try {
      await createPurchaseRequest({ note: buildNote(form) });
      Alert.alert(MARKET_TEXTS.orderSuccess, undefined, [
        { text: 'OK', onPress: () => router.replace('/market/orders') },
      ]);
    } catch {
      Alert.alert(MARKET_TEXTS.loadError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreen title={MARKET_TEXTS.checkout}>
      <Card ui={ui}>
        <Field
          s={s}
          label="شماره تماس"
          value={form.phone}
          onChangeText={(v) => setField('phone', v)}
          error={errors.phone}
          keyboardType="phone-pad"
          editable={!submitting}
        />
        <Field
          s={s}
          label="استان"
          value={form.province}
          onChangeText={(v) => setField('province', v)}
          error={errors.province}
          editable={!submitting}
        />
        <Field
          s={s}
          label="شهر"
          value={form.city}
          onChangeText={(v) => setField('city', v)}
          error={errors.city}
          editable={!submitting}
        />
        <Field
          s={s}
          label="آدرس"
          value={form.address}
          onChangeText={(v) => setField('address', v)}
          error={errors.address}
          multiline
          editable={!submitting}
        />
        <Field
          s={s}
          label="نام شرکت (اختیاری)"
          value={form.companyName}
          onChangeText={(v) => setField('companyName', v)}
          editable={!submitting}
        />
        <Field
          s={s}
          label="توضیحات (اختیاری)"
          value={form.note}
          onChangeText={(v) => setField('note', v)}
          multiline
          editable={!submitting}
        />
      </Card>

      <Card ui={ui}>
        <Text style={s.sectionTitle}>{MARKET_TEXTS.termsTitle}</Text>
        {termsLoading ? (
          <ActivityIndicator color={ui.accent} style={{ marginVertical: 16 }} />
        ) : termsError || !terms ? (
          <Pressable onPress={loadTerms} style={s.retryBtn}>
            <Text style={s.retryText}>{MARKET_TEXTS.loadError}</Text>
          </Pressable>
        ) : (
          <Text style={s.termsContent}>{terms.content}</Text>
        )}

        <Pressable
          onPress={toggleTerms}
          disabled={submitting}
          style={s.checkRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: acceptTerms, disabled: submitting }}
        >
          <View style={[s.checkBox, acceptTerms && s.checkBoxOn]}>
            {acceptTerms && <Text style={s.checkMark}>✓</Text>}
          </View>
          <Text style={s.checkLabel}>{MARKET_TEXTS.acceptTerms}</Text>
        </Pressable>
        {!!errors.acceptTerms && <Text style={s.error}>{errors.acceptTerms}</Text>}
      </Card>

      <Text style={s.notice}>{MARKET_TEXTS.shippingNotice}</Text>

      <Pressable
        onPress={submit}
        disabled={submitting || termsLoading}
        style={[s.submitBtn, (submitting || termsLoading) && s.submitBtnDisabled]}
        accessibilityRole="button"
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={s.submitText}>{MARKET_TEXTS.checkout}</Text>
        )}
      </Pressable>
    </AppScreen>
  );
}

const createStyles = (
  ui: Ui,
  row: 'row' | 'row-reverse',
  align: 'left' | 'right'
) =>
  StyleSheet.create({
    label: { color: ui.muted, fontSize: 12, marginTop: 10, marginBottom: 6, textAlign: align },
    input: {
      color: ui.text,
      backgroundColor: ui.surfaceAlt,
      borderWidth: 1,
      borderColor: ui.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      textAlign: align,
    },
    inputMultiline: { minHeight: 70, textAlignVertical: 'top' },
    inputError: { borderColor: ui.danger },
    placeholder: { color: ui.muted },
    error: { color: ui.danger, fontSize: 11, marginTop: 4, textAlign: align },
    sectionTitle: { color: ui.text, fontSize: 14, fontWeight: '800', marginBottom: 8, textAlign: align },
    termsContent: { color: ui.muted, fontSize: 12, lineHeight: 20, textAlign: align },
    retryBtn: {
      height: 40,
      borderRadius: 12,
      backgroundColor: ui.surfaceAlt,
      borderWidth: 1,
      borderColor: ui.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryText: { color: ui.text, fontSize: 13, fontWeight: '700' },
    checkRow: { flexDirection: row, alignItems: 'center', gap: 10, marginTop: 14 },
    checkBox: {
      width: 22,
      height: 22,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: ui.border,
      backgroundColor: ui.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBoxOn: { backgroundColor: ui.accent, borderColor: ui.accent },
    checkMark: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
    checkLabel: { color: ui.text, fontSize: 13, fontWeight: '700', flex: 1, textAlign: align },
    notice: { color: ui.muted, fontSize: 11, lineHeight: 17, marginTop: 4, marginBottom: 10, textAlign: align },
    submitBtn: {
      height: 50,
      borderRadius: 14,
      backgroundColor: ui.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitBtnDisabled: { opacity: 0.6 },
    submitText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  });
