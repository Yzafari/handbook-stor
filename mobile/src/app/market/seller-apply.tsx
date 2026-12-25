import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { CheckCircle2, Download, FileSpreadsheet, FileText, X } from 'lucide-react-native';
import { AppScreen } from '../../features/common/AppScreen';
import { SELLER_TEXTS } from '../../features/market/sellerTexts';
import { TOROB } from '../../features/market/marketTheme';
import {
  getMyStoreApplications,
  getStoreApplicationTemplate,
  parseShopExcel,
  submitStoreApplication,
  updateStoreApplication,
  type ShopItemInput,
  type StoreApplicationInput,
} from '../../core/network/market';
import { api } from '../../core/network/api';
import { useAuth } from '../../core/auth/AuthContext';
import { InputNormalizer } from '../../core/utils/inputNormalizer';

type FieldName = keyof StoreApplicationInput;
type FormValues = Record<Exclude<FieldName, 'items' | 'excelFileName'>, string>;

const EMPTY_VALUES: FormValues = {
  name: '',
  managerName: '',
  phone: '',
  province: '',
  city: '',
  address: '',
  description: '',
  licenseNumber: '',
};

const REQUIRED_FIELDS: (keyof FormValues)[] = [
  'name',
  'managerName',
  'phone',
  'province',
  'city',
  'address',
];

const FIELD_CONFIG: { name: keyof FormValues; multiline: boolean; max: number }[] = [
  { name: 'name', multiline: false, max: 120 },
  { name: 'managerName', multiline: false, max: 120 },
  { name: 'phone', multiline: false, max: 20 },
  { name: 'province', multiline: false, max: 60 },
  { name: 'city', multiline: false, max: 60 },
  { name: 'address', multiline: true, max: 300 },
  { name: 'description', multiline: true, max: 1000 },
  { name: 'licenseNumber', multiline: false, max: 20 },
];

function validateSellerField(name: keyof FormValues, raw: string): string | undefined {
  const value = InputNormalizer.normalize(raw);
  if (REQUIRED_FIELDS.includes(name) && !value) return 'تکمیل این فیلد الزامی است.';

  switch (name) {
    case 'name':
      if (value.length < 3) return 'نام فروشگاه باید حداقل ۳ کاراکتر باشد.';
      return undefined;
    case 'managerName':
      if (value.length < 2) return 'حداقل ۲ کاراکتر وارد کنید.';
      return undefined;
    case 'phone': {
      const phone = InputNormalizer.normalizePhone(raw);
      if (!/^09\d{9}$/.test(phone)) {
        return 'شماره موبایل معتبر نیست. نمونه صحیح: ۰۹۱۲۳۴۵۶۷۸۹';
      }
      return undefined;
    }
    case 'province':
    case 'city':
      if (value.length < 2) return 'حداقل ۲ کاراکتر وارد کنید.';
      return undefined;
    case 'address':
      if (value.length < 10) return 'آدرس باید کامل‌تر وارد شود (حداقل ۱۰ کاراکتر).';
      return undefined;
    case 'licenseNumber': {
      if (!value) return undefined;
      const digits = InputNormalizer.normalizeDigits(value).replace(/\s+/g, '');
      if (!/^\d{4,15}$/.test(digits)) {
        return 'شماره مجوز باید فقط شامل ۴ تا ۱۵ رقم باشد (فارسی یا انگلیسی).';
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

function validateForm(form: FormValues): Partial<Record<keyof FormValues, string>> {
  const errors: Partial<Record<keyof FormValues, string>> = {};
  for (const field of FIELD_CONFIG) {
    const message = validateSellerField(field.name, form[field.name]);
    if (message) errors[field.name] = message;
  }
  return errors;
}

function normalizeForm(form: FormValues): FormValues {
  return {
    name: InputNormalizer.normalize(form.name),
    managerName: InputNormalizer.normalize(form.managerName),
    phone: InputNormalizer.normalizePhone(form.phone),
    province: InputNormalizer.normalize(form.province),
    city: InputNormalizer.normalize(form.city),
    address: InputNormalizer.normalize(form.address),
    description: InputNormalizer.normalize(form.description),
    licenseNumber: InputNormalizer.normalizeDigits(form.licenseNumber).replace(/\s+/g, ''),
  };
}

type ServerError = {
  message: string;
  fieldErrors: Partial<Record<keyof FormValues, string>>;
};

function extractServerError(error: unknown): ServerError {
  const anyError = error as any;
  const response = anyError?.response;
  if (!response) {
    return { message: SELLER_TEXTS.errorNetwork, fieldErrors: {} };
  }
  const data = response.data ?? {};
  const status = response.status;
  const fieldErrors: Partial<Record<keyof FormValues, string>> = {};
  const known = Object.keys(EMPTY_VALUES) as (keyof FormValues)[];

  const assign = (rawField: unknown, rawMessage: unknown) => {
    const field = String(rawField ?? '') as keyof FormValues;
    if (!known.includes(field)) return;
    const text = Array.isArray(rawMessage) ? rawMessage.join('، ') : String(rawMessage ?? '');
    if (text) fieldErrors[field] = text;
  };

  if (data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
    Object.entries(data.errors).forEach(([key, value]) => assign(key, value));
  }
  const issues = Array.isArray(data.meta) ? data.meta : (Array.isArray(data.details) ? data.details : []);
  for (const issue of issues) {
    const field = Array.isArray(issue?.path) ? issue.path[0] : issue?.field;
    assign(field, issue?.message);
  }

  let message = typeof data.message === 'string' && data.message.trim()
    ? data.message.trim()
    : `خطا در ثبت درخواست (کد ${status})`;
  if (data.code === 'STORE_APPLICATION_EXISTS') message = SELLER_TEXTS.existsError;
  if (status === 413) message = SELLER_TEXTS.errorBodyTooLarge;
  return { message, fieldErrors };
}

export default function SellerApplyScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [documents, setDocuments] = useState<{ title: string; url: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [excelItems, setExcelItems] = useState<ShopItemInput[]>([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelErrors, setExcelErrors] = useState<string[]>([]);
  const [excelError, setExcelError] = useState<string | undefined>(undefined);
  const [excelBusy, setExcelBusy] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!user) router.replace('/login');
  }, [router, user]);

  useEffect(() => {
    if (!user || !id) {
      setLoading(false);
      return undefined;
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
          name: application.name ?? '',
          managerName: application.managerName ?? '',
          phone: application.phone ? InputNormalizer.toPersianDigits(application.phone) : '',
          province: application.province ?? '',
          city: application.city ?? '',
          address: application.address ?? '',
          description: application.description ?? '',
          licenseNumber: application.licenseNumber ?? '',
        });
        setDocuments(application.documents ?? []);
        setExcelItems(application.applicationItems ?? []);
        setExcelFileName(application.applicationExcelName ?? '');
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

  const previewItems = useMemo(() => {
    if (excelItems.length > 0) return excelItems;
    return [] as ShopItemInput[];
  }, [excelItems]);

  const updateField = (name: keyof FormValues, value: string) => {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    setFormError('');
    if (attemptedSubmit) {
      setErrors(validateForm(nextValues));
    }
  };

  const scrollToTop = () => {
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  };

  const submit = async () => {
    if (saving) return;
    setAttemptedSubmit(true);
    const normalized = normalizeForm(values);
    setValues(normalized);
    const nextErrors = validateForm(normalized);
    setErrors(nextErrors);
    setFormError('');

    if (Object.keys(nextErrors).length > 0 || !user) {
      if (excelErrors.length > 0) setExcelError(SELLER_TEXTS.excelHasErrors);
      scrollToTop();
      return;
    }
    if (excelErrors.length > 0) {
      setExcelError(SELLER_TEXTS.excelHasErrors);
      scrollToTop();
      return;
    }

    const input: StoreApplicationInput = {
      name: normalized.name,
      managerName: normalized.managerName,
      phone: normalized.phone,
      province: normalized.province,
      city: normalized.city,
      address: normalized.address,
      ...(normalized.description ? { description: normalized.description } : {}),
      ...(normalized.licenseNumber ? { licenseNumber: normalized.licenseNumber } : {}),
      ...(excelItems.length > 0 ? { items: excelItems } : {}),
      ...(excelFileName ? { excelFileName } : {}),
      documents,
    } as StoreApplicationInput;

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
      const serverError = extractServerError(error);
      if (Object.keys(serverError.fieldErrors).length > 0) {
        setErrors((current) => ({ ...current, ...serverError.fieldErrors }));
        setFormError(serverError.message);
        scrollToTop();
      } else {
        setFormError(serverError.message);
        scrollToTop();
      }
    } finally {
      setSaving(false);
    }
  };

  const pickAndUploadDocument = async () => {
    if (uploading || saving) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'application/pdf'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const formData = new FormData();
      formData.append('document', {
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType ?? 'application/octet-stream',
      } as unknown as Blob);

      setUploading(true);
      // Do not set Content-Type by hand: the runtime adds the multipart boundary.
      const response = await api.post<{ data: { path: string } }>(
        '/market/store-applications/upload-document',
        formData
      );
      const title = [...asset.name].slice(0, 120).join('');
      setDocuments((current) => [...current, { title, url: response.data.data.path }]);
      setToast('مدرک با موفقیت بارگذاری شد');
    } catch (error: unknown) {
      const serverError = extractServerError(error);
      Alert.alert(SELLER_TEXTS.hubTitle, serverError.message, [{ text: 'باشه' }]);
    } finally {
      setUploading(false);
    }
  };

  const removeDocument = (index: number) => {
    setDocuments((current) => current.filter((_, i) => i !== index));
  };

  const downloadTemplate = async () => {
    if (templateBusy) return;
    setTemplateBusy(true);
    try {
      const { fileName, base64 } = await getStoreApplicationTemplate();
      const directory = FileSystem.cacheDirectory;
      if (!directory) throw new Error('cache directory unavailable');
      const target = `${directory}${fileName || 'shop-items-template.xlsx'}`;
      await FileSystem.writeAsStringAsync(target, base64, { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(target, {
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          dialogTitle: 'قالب اکسل اقلام فروشگاه',
        });
      } else {
        await Share.share({ message: `قالب اکسل در مسیر ${target} ذخیره شد.` });
      }
      setToast(SELLER_TEXTS.templateSaved);
    } catch {
      setToast(SELLER_TEXTS.downloadTemplateError);
    } finally {
      setTemplateBusy(false);
    }
  };

  const pickAndParseExcel = async () => {
    if (excelBusy || saving) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const fileName = (asset.name || '').toLowerCase();
      if (!fileName.endsWith('.xlsx')) {
        setExcelError('فقط فایل اکسل با پسوند xlsx مجاز است.');
        setExcelItems([]);
        return;
      }
      const maxBytes = 10 * 1024 * 1024;
      if (typeof asset.size === 'number' && asset.size > maxBytes) {
        setExcelError('حجم فایل اکسل نباید بیشتر از ۱۰ مگابایت باشد.');
        setExcelItems([]);
        return;
      }

      setExcelBusy(true);
      setExcelError(undefined);
      const preview = await parseShopExcel({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
      });
      setExcelFileName(preview.fileName || asset.name);
      setExcelItems(preview.items ?? []);
      setExcelErrors(preview.errors ?? []);
      if ((preview.errors ?? []).length > 0) {
        setExcelError(SELLER_TEXTS.excelHasErrors);
      }
    } catch (error: unknown) {
      const serverError = extractServerError(error);
      setExcelError(serverError.message);
      setExcelErrors([]);
    } finally {
      setExcelBusy(false);
    }
  };

  const clearExcel = () => {
    setExcelItems([]);
    setExcelFileName('');
    setExcelErrors([]);
    setExcelError(undefined);
  };

  if (!user) return null;

  if (loading) {
    return (
      <AppScreen title={id ? SELLER_TEXTS.editTitle : SELLER_TEXTS.applyTitle}>
        <ActivityIndicator size="large" color={TOROB.accent} style={styles.loader} />
      </AppScreen>
    );
  }

  return (
    <AppScreen title={id ? SELLER_TEXTS.editTitle : SELLER_TEXTS.applyTitle}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          {!!loadError && <Text style={styles.errorBanner}>{loadError}</Text>}
          {!!formError && (
            <Text style={styles.errorBanner} accessibilityRole="alert">
              {formError}
            </Text>
          )}

          {FIELD_CONFIG.map((field) => {
            const label = SELLER_TEXTS.fields[field.name];
            const required = REQUIRED_FIELDS.includes(field.name);
            const error = attemptedSubmit ? errors[field.name] : undefined;

            return (
              <View key={field.name} style={styles.field}>
                <Text style={styles.label}>
                  {label}
                  {required && <Text style={styles.required}> *</Text>}
                </Text>
                <TextInput
                  value={values[field.name]}
                  onChangeText={(value) => updateField(field.name, value)}
                  editable={!saving && !loadError}
                  multiline={field.multiline}
                  maxLength={field.max}
                  placeholder={SELLER_TEXTS.placeholders[field.name]}
                  placeholderTextColor={TOROB.textSecondary}
                  textAlign="right"
                  textAlignVertical={field.multiline ? 'top' : 'center'}
                  keyboardType={field.name === 'phone' || field.name === 'licenseNumber' ? 'phone-pad' : 'default'}
                  style={[
                    styles.input,
                    field.multiline && styles.multiline,
                    { borderColor: error ? TOROB.danger : TOROB.border },
                  ]}
                />
                {!!error && (
                  <View style={styles.fieldErrorRow}>
                    <Text style={styles.fieldErrorIcon}>!</Text>
                    <Text style={styles.fieldError} accessibilityRole="alert">
                      {error}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{SELLER_TEXTS.docsTitle}</Text>
            <Text style={styles.sectionHint}>{SELLER_TEXTS.docsNote}</Text>
            {documents.map((doc, index) => (
              <View key={`${doc.url}-${index}`} style={styles.fileRow}>
                <FileText size={16} color={TOROB.success} />
                <Text style={styles.fileName} numberOfLines={1}>{doc.title}</Text>
                <CheckCircle2 size={16} color={TOROB.success} />
                <Pressable onPress={() => removeDocument(index)} hitSlop={8} accessibilityRole="button" accessibilityLabel={SELLER_TEXTS.removeFile}>
                  <X size={16} color={TOROB.danger} />
                </Pressable>
              </View>
            ))}
            <Pressable
              onPress={() => void pickAndUploadDocument()}
              disabled={uploading || saving || Boolean(loadError)}
              accessibilityRole="button"
              style={[styles.outlineButton, (uploading || saving || Boolean(loadError)) && styles.disabled]}
            >
              <Text style={styles.outlineButtonText}>
                {uploading ? SELLER_TEXTS.uploading : SELLER_TEXTS.uploadDoc}
              </Text>
            </Pressable>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{SELLER_TEXTS.excelTitle}</Text>
            <Pressable
              onPress={() => void downloadTemplate()}
              disabled={templateBusy || saving}
              accessibilityRole="button"
              style={[styles.outlineButton, (templateBusy || saving) && styles.disabled]}
            >
              <Download size={15} color={TOROB.success} />
              <Text style={[styles.outlineButtonText, { color: TOROB.success }]}>
                {templateBusy ? SELLER_TEXTS.downloadingTemplate : SELLER_TEXTS.downloadTemplate}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void pickAndParseExcel()}
              disabled={excelBusy || saving}
              accessibilityRole="button"
              style={[styles.outlineButton, (excelBusy || saving) && styles.disabled]}
            >
              <FileSpreadsheet size={15} color={TOROB.accent} />
              <Text style={[styles.outlineButtonText, { color: TOROB.accent }]}>
                {excelBusy ? SELLER_TEXTS.parsingExcel : SELLER_TEXTS.uploadExcel}
              </Text>
            </Pressable>

            {!!excelFileName && (
              <View style={styles.fileRow}>
                <FileSpreadsheet size={16} color={TOROB.success} />
                <Text style={styles.fileName} numberOfLines={1}>{excelFileName}</Text>
                <CheckCircle2 size={16} color={TOROB.success} />
                <Pressable onPress={clearExcel} hitSlop={8} accessibilityRole="button" accessibilityLabel={SELLER_TEXTS.removeFile}>
                  <X size={16} color={TOROB.danger} />
                </Pressable>
              </View>
            )}

            {excelErrors.length > 0 && (
              <View style={styles.excelErrorsBox}>
                {excelErrors.map((message) => (
                  <Text key={message} style={styles.excelErrorLine}>• {message}</Text>
                ))}
              </View>
            )}
            {!!excelError && (
              <View style={styles.fieldErrorRow}>
                <Text style={styles.fieldErrorIcon}>!</Text>
                <Text style={styles.fieldError}>{excelError}</Text>
              </View>
            )}
            {excelErrors.length === 0 && !!excelError && excelError !== SELLER_TEXTS.excelHasErrors && (
              <Text style={styles.sectionHint}>{SELLER_TEXTS.excelNoItems}</Text>
            )}

            {previewItems.length > 0 && (
              <View style={styles.previewWrap}>
                <Text style={styles.previewTitle}>
                  {SELLER_TEXTS.excelPreviewTitle.replace('{count}', InputNormalizer.toPersianDigits(previewItems.length))}
                </Text>
                {previewItems.map((item, index) => (
                  <View key={`${item.code}-${index}`} style={styles.previewRow}>
                    <Text style={styles.previewName} numberOfLines={2}>{item.name}</Text>
                    <Text style={styles.previewMeta} numberOfLines={1}>
                      {`کد: ${InputNormalizer.toPersianDigits(item.code)} · ${InputNormalizer.formatToman(Number(item.price) || 0)} · موجودی: ${InputNormalizer.toPersianDigits(Number(item.stock ?? 0))}`}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          <Pressable
            onPress={() => void submit()}
            disabled={saving || Boolean(loadError)}
            accessibilityRole="button"
            style={[styles.submitButton, (saving || Boolean(loadError)) && styles.disabled]}
          >
            {saving ? (
              <View style={styles.submitRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.submitText}>{SELLER_TEXTS.saving}</Text>
              </View>
            ) : (
              <Text style={styles.submitText}>{SELLER_TEXTS.submit}</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      {!!toast && (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: 28 },
  loader: { marginTop: 36 },
  field: { marginBottom: 14 },
  label: { color: TOROB.textPrimary, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  required: { color: TOROB.accent },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: TOROB.card,
    color: TOROB.textPrimary,
  },
  multiline: { minHeight: 100 },
  fieldErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  fieldErrorIcon: {
    color: '#FFFFFF',
    backgroundColor: TOROB.danger,
    width: 15,
    height: 15,
    borderRadius: 8,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 15,
    overflow: 'hidden',
  },
  fieldError: { color: TOROB.danger, fontSize: 12, flex: 1, textAlign: 'right' },
  errorBanner: {
    color: '#FECACA',
    backgroundColor: '#2A1414',
    borderColor: '#7F1D1D',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontSize: 12,
    lineHeight: 20,
    textAlign: 'right',
    marginBottom: 12,
  },
  section: {
    backgroundColor: TOROB.card,
    borderColor: TOROB.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  sectionTitle: { color: TOROB.textPrimary, fontSize: 14, fontWeight: '800', textAlign: 'right' },
  sectionHint: { color: TOROB.textSecondary, fontSize: 12, lineHeight: 19, marginTop: 5, textAlign: 'right' },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TOROB.searchBar,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 8,
  },
  fileName: { flex: 1, color: TOROB.textPrimary, fontSize: 12, fontWeight: '600', textAlign: 'right' },
  outlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: TOROB.border,
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 8,
    backgroundColor: TOROB.searchBar,
  },
  outlineButtonText: { color: TOROB.textPrimary, fontSize: 13, fontWeight: '700' },
  excelErrorsBox: {
    marginTop: 8,
    backgroundColor: '#2A1414',
    borderColor: '#7F1D1D',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  excelErrorLine: { color: '#FECACA', fontSize: 12, lineHeight: 19, textAlign: 'right' },
  previewWrap: { marginTop: 12, gap: 6 },
  previewTitle: { color: TOROB.textPrimary, fontSize: 13, fontWeight: '800', textAlign: 'right', marginBottom: 2 },
  previewRow: {
    backgroundColor: TOROB.searchBar,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  previewName: { color: TOROB.textPrimary, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  previewMeta: { color: TOROB.textSecondary, fontSize: 11, textAlign: 'right' },
  submitButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    padding: 14,
    marginTop: 4,
    backgroundColor: TOROB.accent,
  },
  submitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  toast: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    backgroundColor: TOROB.card,
    borderColor: TOROB.border,
  },
  toastText: { fontSize: 13, fontWeight: '600', color: TOROB.textPrimary, textAlign: 'center' },
});
