import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { ArrowRight, Bell, BellRing, FileDown, Plus, Trash2 } from 'lucide-react-native';
import { useTheme } from '../../../../core/theme/ThemeContext';
import { findTool } from '../../registry/tools.registry';
import { printToolReport } from '../../services/pdfReport.service';
import type { ReportPayload, ReportRow } from '../../utils/reportHtml';
import { parseNumber } from '../../utils/numberInput';
import {
  advanceDepreciation,
  advancePayment,
  contractAdjustment,
  contractCalculator,
  contractClearance,
  contractPercent,
  daysUntil,
  deadlineStatus,
  eidiSenavat,
  formatFa,
  formatRial,
  insuranceShare,
  leaveBalance,
  percentAnalysis,
  pettyCashSummary,
  warehouseSummary,
} from '../../services/financial.service';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch {
  // Notification handler is only available in the native app.
}

/* ---------------------------------- helpers ---------------------------------- */

function read(value: string, fallback: number | null = null): number | null {
  const parsed = parseNumber(String(value ?? ''));
  return parsed === null ? fallback : parsed;
}

function useStoredState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!active || !raw) return;
        try {
          setValue(JSON.parse(raw) as T);
        } catch {
          // Ignore malformed storage.
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [key]);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  }, [key, value, loaded]);

  return [value, setValue] as const;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="text-base font-bold text-gray-800 dark:text-gray-100">{label}</Text>
      {children}
      {hint ? <Text className="text-[11px] text-gray-500 dark:text-gray-400">{hint}</Text> : null}
    </View>
  );
}

function Input(props: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: 'decimal-pad' | 'numeric' | 'default' | 'numbers-and-punctuation';
}) {
  const { isDark } = useTheme();
  return (
    <TextInput
      value={props.value}
      onChangeText={props.onChangeText}
      placeholder={props.placeholder}
      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
      keyboardType={props.keyboardType ?? 'decimal-pad'}
      className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-right text-base text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-white"
    />
  );
}

function ResultRow({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2 border-b border-gray-100 py-2 last:border-b-0 dark:border-gray-800">
      <Text className="text-base text-gray-500 dark:text-gray-400">{label}</Text>
      <Text className="text-base font-bold text-gray-900 dark:text-white" style={{ writingDirection: 'ltr' }}>
        {value}
        {unit ? ` ${unit}` : ''}
      </Text>
    </View>
  );
}

function ResultBox({ title = 'نتیجه', rows }: { title?: string; rows: { label: string; value: string; unit?: string }[] }) {
  return (
    <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <Text className="mb-1 text-lg font-bold text-gray-900 dark:text-white">{title}</Text>
      {rows.map((row, index) => (
        <ResultRow key={`${row.label}-${index}`} {...row} />
      ))}
    </View>
  );
}

function ErrorBox({ message }: { message: string }) {
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
    >
      {message}
    </Text>
  );
}

function PrimaryButton({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="mt-1 flex-row items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3.5"
      style={{ opacity: busy ? 0.6 : 1 }}
    >
      <Text className="text-lg font-bold text-white">{busy ? 'در حال آماده‌سازی…' : label}</Text>
    </Pressable>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <Text className="rounded-xl bg-gray-100 p-3 text-right text-base leading-7 text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">
      {children}
    </Text>
  );
}

function rowsToReportRows(rows: { label: string; value: string; unit?: string }[]): ReportRow[] {
  return rows.map((row) => ({
    label: row.label,
    value: `${row.value}${row.unit ? ` ${row.unit}` : ''}`,
  }));
}

function usePdf(toolId: string) {
  const [printing, setPrinting] = useState(false);
  const tool = findTool(toolId);

  const exportPdf = async (payload: ReportPayload | null) => {
    if (printing) return;
    if (!payload) {
      Alert.alert('ابتدا محاسبه کنید', 'برای دریافت PDF، ابتدا محاسبه را انجام دهید.');
      return;
    }
    setPrinting(true);
    try {
      await printToolReport({
        ...payload,
        title: payload.title || tool?.name || 'گزارش',
        subtitle: payload.subtitle || tool?.description,
      });
    } catch (caught) {
      Alert.alert('خطا در ساخت گزارش', caught instanceof Error ? caught.message : 'ساخت فایل PDF ناموفق بود.');
    } finally {
      setPrinting(false);
    }
  };

  return { printing, exportPdf };
}

function ToolFrame({
  toolId,
  children,
  onPdf,
  printing,
}: {
  toolId: string;
  children: React.ReactNode;
  onPdf: () => void;
  printing: boolean;
}) {
  const router = useRouter();
  const { isDark } = useTheme();
  const tool = findTool(toolId);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          onPress={() => router.back()}
          className="h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
        >
          <ArrowRight size={20} color={isDark ? '#E5E7EB' : '#111827'} />
        </Pressable>

        <Text numberOfLines={1} className="flex-1 text-center text-xl font-bold text-gray-900 dark:text-white">
          {tool?.name ?? 'ابزار مالی'}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="دریافت PDF"
          onPress={onPdf}
          disabled={printing}
          className="h-10 w-10 items-center justify-center rounded-full bg-violet-600"
          style={{ opacity: printing ? 0.6 : 1 }}
        >
          <FileDown size={19} color="#FFFFFF" />
        </Pressable>
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-4 py-4 pb-32"
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/* ---------------------------- آلارم سررسید و تعهدات ---------------------------- */

type AlarmEntry = { id: string; title: string; date: string; reminderDays?: number };

function useAlarm(storageKey: string, entries: AlarmEntry[], enabled: boolean) {
  const today = new Date();
  const alarms = entries
    .map((entry) => {
      const days = daysUntil(entry.date, today);
      return { ...entry, days, status: deadlineStatus(days, entry.reminderDays ?? 7) };
    })
    .filter((entry) => entry.status.alarm)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  const [canAsk, setCanAsk] = useState(true);

  useEffect(() => {
    let active = true;
    Notifications.getPermissionsAsync()
      .then((result) => {
        if (active) setCanAsk(result.status !== 'granted');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const enable = async () => {
    try {
      const current = await Notifications.getPermissionsAsync();
      let granted = current.status === 'granted';
      if (!granted) {
        const requested = await Notifications.requestPermissionsAsync();
        granted = requested.status === 'granted';
      }
      setCanAsk(!granted);
      if (!granted) {
        Alert.alert('اجازه اعلان داده نشد', 'برای آلارم، اجازهٔ اعلان را از تنظیمات دستگاه فعال کنید.');
      }
    } catch {
      Alert.alert('اعلان در دسترس نیست', 'این دستگاه اجازهٔ اعلان را پشتیبانی نمی‌کند؛ آلارم در صفحه نمایش داده می‌شود.');
    }
  };

  const alarmKey = alarms.map((item) => `${item.id}-${item.days}`).join('|');

  useEffect(() => {
    if (!enabled || alarms.length === 0) return;
    const dayKey = new Date().toISOString().slice(0, 10);
    const seenKey = `${storageKey}.notified`;
    let cancelled = false;

    const notify = async () => {
      let seen: Record<string, boolean> = {};
      try {
        const raw = await AsyncStorage.getItem(seenKey);
        seen = raw ? JSON.parse(raw) : {};
      } catch {
        seen = {};
      }

      let changed = false;
      for (const item of alarms) {
        const key = `${item.id}-${dayKey}`;
        if (seen[key]) continue;
        seen[key] = true;
        changed = true;
        try {
          await Notifications.scheduleNotificationAsync({
            content: { title: `آلارم: ${item.title}`, body: item.status.label },
            trigger: null,
          });
        } catch {
          // In-app banner still shows the alarm.
        }
      }

      if (changed && !cancelled) {
        try {
          await AsyncStorage.setItem(seenKey, JSON.stringify(seen));
        } catch {
          // Ignore storage errors.
        }
      }
    };

    void notify();
    return () => {
      cancelled = true;
    };
  }, [alarmKey, enabled, storageKey]);

  return { alarms, canAsk, enable };
}

function AlarmBanner({
  alarms,
  canAsk,
  onEnable,
}: {
  alarms: { id: string; title: string; date: string; status: { label: string } }[];
  canAsk: boolean;
  onEnable: () => void;
}) {
  if (alarms.length === 0) return null;
  return (
    <View className="gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <BellRing size={18} color="#B45309" />
          <Text className="text-base font-bold text-amber-800 dark:text-amber-200">
            آلارم فعال ({formatFa(alarms.length, 0)} مورد)
          </Text>
        </View>
        {canAsk ? (
          <Pressable
            onPress={onEnable}
            accessibilityRole="button"
            accessibilityLabel="فعال‌سازی آلارم"
            className="flex-row items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2"
          >
            <Bell size={14} color="#FFFFFF" />
            <Text className="text-sm font-bold text-white">فعال‌سازی آلارم</Text>
          </Pressable>
        ) : null}
      </View>
      {alarms.map((item) => (
        <Text key={item.id} className="text-base text-amber-900 dark:text-amber-100">
          · {item.title} — {item.date} — {item.status.label}
        </Text>
      ))}
    </View>
  );
}

/* ------------------------------ ۱. درصد پلوس/مینوس ------------------------------ */

function ContractPercentScreen({ toolId }: { toolId: string }) {
  const [amount, setAmount] = useState('1000000000');
  const [percent, setPercent] = useState('10');
  const [mode, setMode] = useState<'plus' | 'minus'>('plus');
  const [result, setResult] = useState<ReturnType<typeof contractPercent> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(amount);
    const p = read(percent);
    if (base === null || p === null) {
      setError('مبلغ قرارداد و درصد را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(contractPercent({ amount: base, percent: p, mode }));
  };

  const rows = result
    ? [
        { label: 'مبلغ قرارداد', value: formatRial(result.base), unit: 'ریال' },
        { label: 'درصد اعمال‌شده', value: formatFa(result.percent, 2), unit: '٪' },
        { label: result.mode === 'minus' ? 'مبلغ مینوس' : 'مبلغ پلوس', value: formatRial(result.delta), unit: 'ریال' },
        { label: 'مبلغ جدید قرارداد', value: formatRial(result.newAmount), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? {
                title: 'درصد پلوس و مینوس قرارداد',
                sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }],
              }
            : null
        )
      }
    >
      <Note>مبلغ پلوس یا مینوس = مبلغ قرارداد × درصد ÷ ۱۰۰ ؛ مبلغ جدید = مبلغ قرارداد ± مبلغ پلوس یا مینوس.</Note>
      <Field label="مبلغ قرارداد (ریال)">
        <Input value={amount} onChangeText={setAmount} />
      </Field>
      <Field label="درصد (٪)">
        <Input value={percent} onChangeText={setPercent} />
      </Field>
      <Field label="نوع تغییر">
        <View className="flex-row gap-2">
          {(['plus', 'minus'] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setMode(item)}
              className={
                mode === item
                  ? 'flex-1 items-center rounded-xl bg-green-600 px-3 py-2.5'
                  : 'flex-1 items-center rounded-xl bg-gray-100 px-3 py-2.5 dark:bg-gray-800'
              }
            >
              <Text className={mode === item ? 'text-base font-bold text-white' : 'text-base font-semibold text-gray-700 dark:text-gray-300'}>
                {item === 'plus' ? 'پلوس (افزایش)' : 'مینوس (کاهش)'}
              </Text>
            </Pressable>
          ))}
        </View>
      </Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۲. سهم بیمه ------------------------------ */

function InsuranceScreen({ toolId }: { toolId: string }) {
  const [baseSalary, setBaseSalary] = useState('100000000');
  const [employerRate, setEmployerRate] = useState('23');
  const [workerRate, setWorkerRate] = useState('7');
  const [result, setResult] = useState<ReturnType<typeof insuranceShare> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(baseSalary);
    const er = read(employerRate);
    const wr = read(workerRate);
    if (base === null || er === null || wr === null) {
      setError('مبنای بیمه و درصدها را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(insuranceShare({ baseSalary: base, employerRate: er, workerRate: wr }));
  };

  const rows = result
    ? [
        { label: 'مبنای بیمه', value: formatRial(result.base), unit: 'ریال' },
        { label: `سهم کارفرما (${formatFa(result.employerRate, 2)}٪)`, value: formatRial(result.employer), unit: 'ریال' },
        { label: `سهم کارگر (${formatFa(result.workerRate, 2)}٪)`, value: formatRial(result.worker), unit: 'ریال' },
        { label: `جمع بیمه (${formatFa(result.totalRate, 2)}٪)`, value: formatRial(result.total), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'سهم بیمه کارفرما و کارگر', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>سهم کارفرما = مبنای بیمه × ۲۳٪ (شامل ۳٪ بیمه بیکاری) ؛ سهم کارگر = مبنای بیمه × ۷٪ ؛ جمع = ۳۰٪ مبنای بیمه.</Note>
      <Field label="مبنای بیمه ماهانه (ریال)">
        <Input value={baseSalary} onChangeText={setBaseSalary} />
      </Field>
      <Field label="درصد سهم کارفرما (٪)">
        <Input value={employerRate} onChangeText={setEmployerRate} />
      </Field>
      <Field label="درصد سهم کارگر (٪)">
        <Input value={workerRate} onChangeText={setWorkerRate} />
      </Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۳. مفاصاحساب ------------------------------ */

function ClearanceScreen({ toolId }: { toolId: string }) {
  const [amount, setAmount] = useState('1000000000');
  const [insurancePercent, setInsurancePercent] = useState('16.67');
  const [taxPercent, setTaxPercent] = useState('5');
  const [municipalityPercent, setMunicipalityPercent] = useState('5');
  const [result, setResult] = useState<ReturnType<typeof contractClearance> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(amount);
    const ins = read(insurancePercent);
    const tax = read(taxPercent);
    const mun = read(municipalityPercent);
    if ([base, ins, tax, mun].some((value) => value === null)) {
      setError('مبلغ قرارداد و درصدها را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(
      contractClearance({
        amount: base as number,
        insurancePercent: ins as number,
        taxPercent: tax as number,
        municipalityPercent: mun as number,
      })
    );
  };

  const rows = result
    ? [
        { label: 'مبلغ قرارداد', value: formatRial(result.base), unit: 'ریال' },
        { label: 'کسور بیمه', value: formatRial(result.insurance), unit: 'ریال' },
        { label: 'کسور مالیات', value: formatRial(result.tax), unit: 'ریال' },
        { label: 'کسور عوارض شهرداری', value: formatRial(result.municipality), unit: 'ریال' },
        { label: 'جمع کسور', value: formatRial(result.deductions), unit: 'ریال' },
        { label: 'مبلغ مفاصاحساب (خالص)', value: formatRial(result.net), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه مفاصاحساب قرارداد', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>هر کسر = مبلغ قرارداد × درصد ÷ ۱۰۰ ؛ مفاصاحساب = مبلغ قرارداد − جمع کسور.</Note>
      <Field label="مبلغ قرارداد (ریال)"><Input value={amount} onChangeText={setAmount} /></Field>
      <Field label="درصد بیمه (٪)"><Input value={insurancePercent} onChangeText={setInsurancePercent} /></Field>
      <Field label="درصد مالیات (٪)"><Input value={taxPercent} onChangeText={setTaxPercent} /></Field>
      <Field label="درصد عوارض شهرداری (٪)"><Input value={municipalityPercent} onChangeText={setMunicipalityPercent} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۴. مدیریت تنخواه ------------------------------ */

type Expense = { id: string; title: string; amount: number };

function PettyCashScreen({ toolId }: { toolId: string }) {
  const [initial, setInitial] = useStoredState<string>('gridhand.pettycash.initial', '50000000');
  const [expenses, setExpenses] = useStoredState<Expense[]>('gridhand.pettycash.expenses', []);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const summary = useMemo(() => pettyCashSummary(read(initial, 0), expenses), [initial, expenses]);

  const addExpense = () => {
    setError('');
    const value = read(amount);
    if (!title.trim()) return setError('عنوان هزینه را وارد کن.');
    if (value === null || value <= 0) return setError('مبلغ هزینه باید عددی بزرگ‌تر از صفر باشد.');
    setExpenses((list) => [...list, { id: `${Date.now()}`, title: title.trim(), amount: value }]);
    setTitle('');
    setAmount('');
  };

  const rows = [
    { label: 'مبلغ تنخواه', value: formatRial(summary.initial), unit: 'ریال' },
    { label: 'جمع هزینه‌ها', value: formatRial(summary.totalExpenses), unit: 'ریال' },
    { label: 'باقی‌مانده', value: formatRial(summary.remaining), unit: 'ریال' },
  ];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf({
          title: 'مدیریت تنخواه',
          sections: [
            { title: 'خلاصه', rows: rowsToReportRows(rows) },
            {
              title: 'هزینه‌ها',
              rows: expenses.map((item, index) => ({
                label: `${formatFa(index + 1, 0)}. ${item.title}`,
                value: `${formatRial(item.amount)} ریال`,
              })),
            },
          ],
        })
      }
    >
      <Note>مبلغ تنخواه را ثبت کن، هزینه‌ها را یک‌به‌یک کسر کن و باقی‌مانده تنخواه را ببین. اطلاعات روی همین دستگاه ذخیره می‌شود.</Note>
      <Field label="مبلغ تنخواه (ریال)"><Input value={initial} onChangeText={setInitial} /></Field>
      <View className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-800/60">
        <Text className="text-sm text-gray-500 dark:text-gray-400">باقی‌مانده تنخواه</Text>
        <Text
          className={summary.remaining < 0 ? 'text-xl font-extrabold text-red-600' : 'text-xl font-extrabold text-emerald-700 dark:text-emerald-400'}
          style={{ writingDirection: 'ltr' }}
        >
          {formatRial(summary.remaining)} ریال
        </Text>
      </View>
      <Field label="عنوان هزینه"><Input value={title} onChangeText={setTitle} placeholder="مثلاً کرایه خودرو" keyboardType="default" /></Field>
      <Field label="مبلغ هزینه (ریال)"><Input value={amount} onChangeText={setAmount} /></Field>
      <PrimaryButton label="ثبت هزینه" onPress={addExpense} />
      <ErrorBox message={error} />
      {expenses.length === 0 ? (
        <Text className="text-center text-base text-gray-400">هزینه‌ای ثبت نشده است.</Text>
      ) : (
        expenses.map((item, index) => (
          <View key={item.id} className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <Text className="text-base text-gray-500 dark:text-gray-400">{formatFa(index + 1, 0)}</Text>
            <Text className="flex-1 text-right text-base font-bold text-gray-900 dark:text-white">{item.title}</Text>
            <Text className="text-base font-bold text-gray-900 dark:text-white" style={{ writingDirection: 'ltr' }}>{formatRial(item.amount)}</Text>
            <Pressable
              onPress={() => setExpenses((list) => list.filter((row) => row.id !== item.id))}
              accessibilityRole="button"
              accessibilityLabel="حذف"
              className="p-1"
            >
              <Trash2 size={18} color="#DC2626" />
            </Pressable>
          </View>
        ))
      )}
      <ResultBox rows={rows} />
    </ToolFrame>
  );
}

/* ------------------------------ ۵. سررسید قراردادها ------------------------------ */

type Deadline = { id: string; title: string; date: string; reminderDays: number };

function ContractDeadlinesScreen({ toolId }: { toolId: string }) {
  const [items, setItems] = useStoredState<Deadline[]>('gridhand.contract-deadlines', []);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [reminderDays, setReminderDays] = useState('7');
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);
  const { alarms, canAsk, enable } = useAlarm('gridhand.contract-deadlines', items, true);

  const add = () => {
    setError('');
    if (!title.trim()) return setError('عنوان قرارداد را وارد کن.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('تاریخ سررسید را به شکل ۲۰۲۶-۱۲-۳۱ وارد کن.');
    setItems((list) => [
      ...list,
      { id: `${Date.now()}`, title: title.trim(), date, reminderDays: read(reminderDays, 7) ?? 7 },
    ]);
    setTitle('');
    setDate('');
  };

  const today = new Date();
  const rows = items
    .map((item) => ({
      ...item,
      days: daysUntil(item.date, today),
      status: deadlineStatus(daysUntil(item.date, today), item.reminderDays ?? 7),
    }))
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf({
          title: 'مدیریت سررسید قراردادها',
          sections: [
            {
              title: 'سررسیدها',
              rows: rows.map((row) => ({ label: row.title, value: `${row.date} — ${row.status.label}` })),
            },
          ],
        })
      }
    >
      <Note>سررسید قراردادها را ثبت کن. آلارم برای قراردادهای گذشته یا نزدیک به سررسید (بر اساس روز یادآوری) نمایش داده می‌شود.</Note>
      <AlarmBanner alarms={alarms} canAsk={canAsk} onEnable={() => void enable()} />
      <Field label="عنوان قرارداد"><Input value={title} onChangeText={setTitle} placeholder="مثلاً قرارداد خط ۲۰ کیلوولت" keyboardType="default" /></Field>
      <Field label="تاریخ سررسید (میلادی: 2026-12-31)" hint="قالب تاریخ: سال-ماه-روز"><Input value={date} onChangeText={setDate} placeholder="2026-12-31" keyboardType="numbers-and-punctuation" /></Field>
      <Field label="یادآوری چند روز قبل"><Input value={reminderDays} onChangeText={setReminderDays} keyboardType="numeric" /></Field>
      <PrimaryButton label="افزودن سررسید" onPress={add} />
      <ErrorBox message={error} />
      {rows.length === 0 ? (
        <Text className="text-center text-base text-gray-400">سررسیدی ثبت نشده است.</Text>
      ) : (
        rows.map((row) => (
          <View key={row.id} className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <View className="flex-1 gap-1">
              <Text className="text-base font-bold text-gray-900 dark:text-white">{row.title}</Text>
              <Text className="text-sm text-gray-500 dark:text-gray-400" style={{ writingDirection: 'ltr' }}>{row.date}</Text>
              <Text className={
                row.status.key === 'overdue'
                  ? 'text-sm font-bold text-red-600'
                  : row.status.key === 'today' || row.status.key === 'soon'
                    ? 'text-sm font-bold text-amber-700 dark:text-amber-300'
                    : 'text-sm font-bold text-emerald-700 dark:text-emerald-400'
              }>
                {row.status.label}
              </Text>
            </View>
            <Pressable
              onPress={() => setItems((list) => list.filter((item) => item.id !== row.id))}
              accessibilityRole="button"
              accessibilityLabel="حذف"
              className="p-1"
            >
              <Trash2 size={18} color="#DC2626" />
            </Pressable>
          </View>
        ))
      )}
    </ToolFrame>
  );
}

/* ------------------------------ ۶. تقویم تعهدات ------------------------------ */

type Obligation = { id: string; title: string; date: string; note: string; reminderDays: number };

function ObligationsCalendarScreen({ toolId }: { toolId: string }) {
  const [items, setItems] = useStoredState<Obligation[]>('gridhand.obligations', []);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [reminderDays, setReminderDays] = useState('3');
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);
  const { alarms, canAsk, enable } = useAlarm('gridhand.obligations', items, true);

  const add = () => {
    setError('');
    if (!title.trim()) return setError('عنوان تعهد را وارد کن.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('تاریخ تعهد را به شکل ۲۰۲۶-۱۲-۳۱ وارد کن.');
    setItems((list) => [
      ...list,
      { id: `${Date.now()}`, title: title.trim(), date, note: note.trim(), reminderDays: read(reminderDays, 3) ?? 3 },
    ]);
    setTitle('');
    setDate('');
    setNote('');
  };

  const today = new Date();
  const rows = items
    .map((item) => ({
      ...item,
      days: daysUntil(item.date, today),
      status: deadlineStatus(daysUntil(item.date, today), item.reminderDays ?? 3),
    }))
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf({
          title: 'تقویم تعهدات',
          sections: [
            {
              title: 'تعهدها',
              rows: rows.map((row) => ({
                label: row.title,
                value: `${row.date} — ${row.status.label}${row.note ? ` — ${row.note}` : ''}`,
              })),
            },
          ],
        })
      }
    >
      <Note>تعهدها و کارهای دارای تاریخ را ثبت کن و آلارم یادآوری بگیر. تقویم بر اساس تاریخ مرتب می‌شود.</Note>
      <AlarmBanner alarms={alarms} canAsk={canAsk} onEnable={() => void enable()} />
      <Field label="عنوان تعهد"><Input value={title} onChangeText={setTitle} placeholder="مثلاً ارسال صورت‌وضعیت" keyboardType="default" /></Field>
      <Field label="تاریخ (میلادی: 2026-12-31)" hint="قالب تاریخ: سال-ماه-روز"><Input value={date} onChangeText={setDate} placeholder="2026-12-31" keyboardType="numbers-and-punctuation" /></Field>
      <Field label="یادآوری چند روز قبل"><Input value={reminderDays} onChangeText={setReminderDays} keyboardType="numeric" /></Field>
      <Field label="توضیح (اختیاری)"><Input value={note} onChangeText={setNote} keyboardType="default" /></Field>
      <PrimaryButton label="افزودن تعهد" onPress={add} />
      <ErrorBox message={error} />
      {rows.length === 0 ? (
        <Text className="text-center text-base text-gray-400">تعهدی ثبت نشده است.</Text>
      ) : (
        rows.map((row) => (
          <View
            key={row.id}
            className={
              row.status.key === 'overdue'
                ? 'gap-2 rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950'
                : row.status.key === 'today' || row.status.key === 'soon'
                  ? 'gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950'
                  : 'gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900'
            }
          >
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1 gap-1">
                <Text className="text-lg font-extrabold text-gray-900 dark:text-white">{row.title}</Text>
                <Text className="text-base text-gray-600 dark:text-gray-300" style={{ writingDirection: 'ltr' }}>{row.date}</Text>
              </View>
              <Pressable
                onPress={() => setItems((list) => list.filter((item) => item.id !== row.id))}
                accessibilityRole="button"
                accessibilityLabel="حذف"
                className="p-1"
              >
                <Trash2 size={18} color="#DC2626" />
              </Pressable>
            </View>
            {row.note ? <Text className="text-base text-gray-500 dark:text-gray-400">{row.note}</Text> : null}
            <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">{row.status.label}</Text>
          </View>
        ))
      )}
    </ToolFrame>
  );
}

/* ------------------------------ ۷. محاسبه‌گر قراردادها ------------------------------ */

function ContractCalculatorScreen({ toolId }: { toolId: string }) {
  const [amount, setAmount] = useState('1000000000');
  const [insurancePercent, setInsurancePercent] = useState('10');
  const [taxPercent, setTaxPercent] = useState('5');
  const [result, setResult] = useState<ReturnType<typeof contractCalculator> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(amount);
    const ins = read(insurancePercent);
    const tax = read(taxPercent);
    if ([base, ins, tax].some((value) => value === null)) {
      setError('مبلغ قرارداد و درصدها را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(contractCalculator({ amount: base as number, insurancePercent: ins as number, taxPercent: tax as number }));
  };

  const rows = result
    ? [
        { label: 'مبلغ قرارداد', value: formatRial(result.base), unit: 'ریال' },
        { label: 'مبلغ بیمه', value: formatRial(result.insurance), unit: 'ریال' },
        { label: 'مبلغ مالیات', value: formatRial(result.tax), unit: 'ریال' },
        { label: 'جمع کسور', value: formatRial(result.deductions), unit: 'ریال' },
        { label: 'باقی‌مانده مبلغ قرارداد', value: formatRial(result.remaining), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه‌گر قراردادها', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>مبلغ بیمه = مبلغ قرارداد × درصد بیمه ÷ ۱۰۰ ؛ مبلغ مالیات = مبلغ قرارداد × درصد مالیات ÷ ۱۰۰ ؛ باقی‌مانده = مبلغ قرارداد − بیمه − مالیات.</Note>
      <Field label="مبلغ قرارداد (ریال)"><Input value={amount} onChangeText={setAmount} /></Field>
      <Field label="درصد بیمه (٪)"><Input value={insurancePercent} onChangeText={setInsurancePercent} /></Field>
      <Field label="درصد مالیات (٪)"><Input value={taxPercent} onChangeText={setTaxPercent} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۸. تحلیل درصدها ------------------------------ */

type PercentItem = { id: number; label: string; percent: string };

function PercentAnalysisScreen({ toolId }: { toolId: string }) {
  const [total, setTotal] = useState('1000000000');
  const [items, setItems] = useState<PercentItem[]>([
    { id: 1, label: 'تجهیزات', percent: '40' },
    { id: 2, label: 'دستمزد', percent: '35' },
    { id: 3, label: 'سربار', percent: '25' },
  ]);
  const [oldValue, setOldValue] = useState('');
  const [newValue, setNewValue] = useState('');
  const [result, setResult] = useState<ReturnType<typeof percentAnalysis> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const update = (id: number, key: 'label' | 'percent', value: string) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, [key]: value } : item)));

  const calculate = () => {
    setError('');
    const base = read(total);
    if (base === null) {
      setError('مبلغ کل را عددی وارد کن.');
      setResult(null);
      return;
    }
    const parsedItems = items
      .filter((item) => item.label.trim() || item.percent.trim())
      .map((item) => ({ label: item.label.trim() || 'بدون عنوان', percent: read(item.percent, 0) ?? 0 }));
    setResult(
      percentAnalysis({
        total: base,
        items: parsedItems,
        oldValue: read(oldValue, 0) ?? 0,
        newValue: read(newValue, 0) ?? 0,
      })
    );
  };

  const rows = result
    ? [
        { label: 'مبلغ کل', value: formatRial(result.total), unit: 'ریال' },
        ...result.rows.map((row) => ({
          label: `${row.label} (${formatFa(row.percent, 2)}٪)`,
          value: formatRial(row.amount),
          unit: 'ریال',
        })),
        { label: 'جمع درصدها', value: formatFa(result.sumPercent, 2), unit: '٪' },
        { label: 'تغییر مقدار', value: formatRial(result.change) },
        { label: 'درصد تغییر', value: result.changePercent === null ? '—' : `${formatFa(result.changePercent, 2)}٪` },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'تحلیل درصدها', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>سهم هر جزء = مبلغ کل × درصد ÷ ۱۰۰ ؛ درصد تغییر = (مقدار جدید − مقدار قدیم) ÷ مقدار قدیم × ۱۰۰.</Note>
      <Field label="مبلغ کل (ریال)"><Input value={total} onChangeText={setTotal} /></Field>
      <Text className="text-base font-bold text-gray-800 dark:text-gray-100">اجزای درصدی</Text>
      {items.map((item) => (
        <View key={item.id} className="flex-row items-end gap-2">
          <View className="flex-1"><Field label="عنوان"><Input value={item.label} onChangeText={(value) => update(item.id, 'label', value)} keyboardType="default" /></Field></View>
          <View className="w-28"><Field label="درصد (٪)"><Input value={item.percent} onChangeText={(value) => update(item.id, 'percent', value)} /></Field></View>
          <Pressable
            onPress={() => setItems((list) => list.filter((row) => row.id !== item.id))}
            accessibilityRole="button"
            accessibilityLabel="حذف"
            className="mb-3 p-1"
          >
            <Trash2 size={18} color="#DC2626" />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => setItems((list) => [...list, { id: Date.now(), label: '', percent: '' }])}
        accessibilityRole="button"
        accessibilityLabel="افزودن جزء"
        className="flex-row items-center justify-center gap-2 rounded-xl border border-gray-300 px-4 py-2.5 dark:border-gray-700"
      >
        <Plus size={16} color="#7C3AED" />
        <Text className="text-base font-bold text-violet-600">افزودن جزء</Text>
      </Pressable>
      <Field label="مقدار قدیم (اختیاری)"><Input value={oldValue} onChangeText={setOldValue} /></Field>
      <Field label="مقدار جدید (اختیاری)"><Input value={newValue} onChangeText={setNewValue} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۹. انبار و تدارکات ------------------------------ */

type WarehouseItem = { id: string; name: string; unit: string; incoming: number; outgoing: number; unitPrice: number };

function WarehouseScreen({ toolId }: { toolId: string }) {
  const [items, setItems] = useStoredState<WarehouseItem[]>('gridhand.warehouse', []);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('عدد');
  const [incoming, setIncoming] = useState('');
  const [outgoing, setOutgoing] = useState('0');
  const [unitPrice, setUnitPrice] = useState('');
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const summary = useMemo(() => warehouseSummary(items), [items]);

  const add = () => {
    setError('');
    if (!name.trim()) return setError('نام کالا را وارد کن.');
    const inValue = read(incoming);
    const outValue = read(outgoing, 0);
    const price = read(unitPrice, 0);
    if (inValue === null || outValue === null || price === null) return setError('تعداد و قیمت را عددی وارد کن.');
    setItems((list) => [
      ...list,
      { id: `${Date.now()}`, name: name.trim(), unit, incoming: inValue, outgoing: outValue, unitPrice: price },
    ]);
    setName('');
    setIncoming('');
    setOutgoing('0');
    setUnitPrice('');
  };

  const rows = [
    { label: 'تعداد اقلام', value: formatFa(summary.count, 0) },
    { label: 'جمع موجودی', value: formatFa(summary.totalStock, 2) },
    { label: 'ارزش کل انبار', value: formatRial(summary.totalValue), unit: 'ریال' },
  ];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf({
          title: 'انبار و تدارکات',
          sections: [
            { title: 'خلاصه', rows: rowsToReportRows(rows) },
            {
              title: 'اقلام',
              rows: summary.rows.map((row) => ({
                label: `${row.name} (${row.unit})`,
                value: `ورود ${formatFa(row.incoming, 2)} · خروج ${formatFa(row.outgoing, 2)} · موجودی ${formatFa(row.stock, 2)} · ارزش ${formatRial(row.value)} ریال`,
              })),
            },
          ],
        })
      }
    >
      <Note>موجودی هر قلم = ورود − خروج ؛ ارزش موجودی = موجودی × قیمت واحد. اطلاعات روی همین دستگاه ذخیره می‌شود.</Note>
      <Field label="نام کالا"><Input value={name} onChangeText={setName} keyboardType="default" /></Field>
      <Field label="واحد"><Input value={unit} onChangeText={setUnit} keyboardType="default" /></Field>
      <Field label="تعداد ورود"><Input value={incoming} onChangeText={setIncoming} /></Field>
      <Field label="تعداد خروج"><Input value={outgoing} onChangeText={setOutgoing} /></Field>
      <Field label="قیمت واحد (ریال)"><Input value={unitPrice} onChangeText={setUnitPrice} /></Field>
      <PrimaryButton label="ثبت کالا" onPress={add} />
      <ErrorBox message={error} />
      {summary.rows.length === 0 ? (
        <Text className="text-center text-base text-gray-400">کالایی ثبت نشده است.</Text>
      ) : (
        summary.rows.map((row) => (
          <View key={row.id} className="gap-1 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-bold text-gray-900 dark:text-white">{row.name} ({row.unit})</Text>
              <Pressable
                onPress={() => setItems((list) => list.filter((item) => item.id !== row.id))}
                accessibilityRole="button"
                accessibilityLabel="حذف"
                className="p-1"
              >
                <Trash2 size={18} color="#DC2626" />
              </Pressable>
            </View>
            <Text className="text-sm text-gray-500 dark:text-gray-400">
              ورود {formatFa(row.incoming, 2)} · خروج {formatFa(row.outgoing, 2)} · موجودی {formatFa(row.stock, 2)}
            </Text>
            <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">
              قیمت واحد {formatRial(row.unitPrice)} · ارزش {formatRial(row.value)} ریال
            </Text>
          </View>
        ))
      )}
      <ResultBox rows={rows} />
    </ToolFrame>
  );
}

/* ------------------------------ ۱۰. تعدیل قراردادها ------------------------------ */

function ContractAdjustmentScreen({ toolId }: { toolId: string }) {
  const [mode, setMode] = useState<'index' | 'coefficient'>('index');
  const [amount, setAmount] = useState('1000000000');
  const [oldIndex, setOldIndex] = useState('100');
  const [newIndex, setNewIndex] = useState('125');
  const [coefficient, setCoefficient] = useState('1.25');
  const [result, setResult] = useState<ReturnType<typeof contractAdjustment> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(amount);
    if (base === null) {
      setResult(null);
      return setError('مبلغ قرارداد را عددی وارد کن.');
    }
    try {
      if (mode === 'index') {
        const oldI = read(oldIndex);
        const newI = read(newIndex);
        if (oldI === null || newI === null) throw new Error('شاخص‌ها را عددی وارد کن.');
        setResult(contractAdjustment({ amount: base, oldIndex: oldI, newIndex: newI, mode }));
      } else {
        const coef = read(coefficient);
        if (coef === null) throw new Error('ضریب تعدیل را عددی وارد کن.');
        setResult(contractAdjustment({ amount: base, coefficient: coef, mode }));
      }
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : 'محاسبه ناموفق بود.');
    }
  };

  const rows = result
    ? [
        { label: 'مبلغ قرارداد', value: formatRial(result.base), unit: 'ریال' },
        { label: 'ضریب تعدیل', value: formatFa(result.factor, 4) },
        { label: 'مبلغ تعدیل', value: formatRial(result.adjustment), unit: 'ریال' },
        { label: 'مبلغ تعدیل‌شده', value: formatRial(result.adjusted), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه تعدیل قراردادها', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>ضریب تعدیل = شاخص جدید ÷ شاخص قدیم ؛ مبلغ تعدیل‌شده = مبلغ قرارداد × ضریب تعدیل ؛ مبلغ تعدیل = مبلغ تعدیل‌شده − مبلغ قرارداد.</Note>
      <Field label="مبلغ قرارداد (ریال)"><Input value={amount} onChangeText={setAmount} /></Field>
      <Field label="روش محاسبه">
        <View className="flex-row gap-2">
          {(['index', 'coefficient'] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setMode(item)}
              className={
                mode === item
                  ? 'flex-1 items-center rounded-xl bg-green-600 px-3 py-2.5'
                  : 'flex-1 items-center rounded-xl bg-gray-100 px-3 py-2.5 dark:bg-gray-800'
              }
            >
              <Text className={mode === item ? 'text-base font-bold text-white' : 'text-base font-semibold text-gray-700 dark:text-gray-300'}>
                {item === 'index' ? 'شاخص قدیم و جدید' : 'ضریب تعدیل مستقیم'}
              </Text>
            </Pressable>
          ))}
        </View>
      </Field>
      {mode === 'index' ? (
        <>
          <Field label="شاخص قدیم"><Input value={oldIndex} onChangeText={setOldIndex} /></Field>
          <Field label="شاخص جدید"><Input value={newIndex} onChangeText={setNewIndex} /></Field>
        </>
      ) : (
        <Field label="ضریب تعدیل"><Input value={coefficient} onChangeText={setCoefficient} /></Field>
      )}
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۱۱. پیش‌پرداخت ------------------------------ */

function AdvancePaymentScreen({ toolId }: { toolId: string }) {
  const [amount, setAmount] = useState('1000000000');
  const [percent, setPercent] = useState('20');
  const [result, setResult] = useState<ReturnType<typeof advancePayment> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const base = read(amount);
    const p = read(percent);
    if (base === null || p === null) {
      setResult(null);
      return setError('مبلغ قرارداد و درصد پیش‌پرداخت را عددی وارد کن.');
    }
    setResult(advancePayment({ amount: base, percent: p }));
  };

  const rows = result
    ? [
        { label: 'مبلغ قرارداد', value: formatRial(result.base), unit: 'ریال' },
        { label: 'درصد پیش‌پرداخت', value: formatFa(result.percent, 2), unit: '٪' },
        { label: 'مبلغ پیش‌پرداخت', value: formatRial(result.advance), unit: 'ریال' },
        { label: 'باقی‌مانده قرارداد', value: formatRial(result.remaining), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه پیش‌پرداخت', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>مبلغ پیش‌پرداخت = مبلغ قرارداد × درصد پیش‌پرداخت ÷ ۱۰۰ ؛ باقی‌مانده = مبلغ قرارداد − مبلغ پیش‌پرداخت.</Note>
      <Field label="مبلغ قرارداد (ریال)"><Input value={amount} onChangeText={setAmount} /></Field>
      <Field label="درصد پیش‌پرداخت (٪)"><Input value={percent} onChangeText={setPercent} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۱۲. استهلاک پیش‌پرداخت ------------------------------ */

function AdvanceDepreciationScreen({ toolId }: { toolId: string }) {
  const [advanceAmount, setAdvanceAmount] = useState('200000000');
  const [mode, setMode] = useState<'percent' | 'installments'>('percent');
  const [deductPercent, setDeductPercent] = useState('20');
  const [installments, setInstallments] = useState('5');
  const [paidInstallments, setPaidInstallments] = useState('1');
  const [result, setResult] = useState<ReturnType<typeof advanceDepreciation> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const advance = read(advanceAmount);
    const paid = read(paidInstallments, 0);
    const pct = read(deductPercent);
    const count = read(installments);
    if (advance === null || paid === null || (mode === 'percent' && pct === null) || (mode === 'installments' && count === null)) {
      setResult(null);
      return setError('همه ورودی‌ها را عددی وارد کن.');
    }
    setResult(
      advanceDepreciation({
        advanceAmount: advance,
        mode,
        deductPercent: pct ?? 20,
        installments: count ?? 4,
        paidInstallments: paid,
      })
    );
  };

  const rows = result
    ? [
        { label: 'مبلغ پیش‌پرداخت', value: formatRial(result.advance), unit: 'ریال' },
        { label: 'استهلاک هر صورت‌وضعیت', value: formatRial(result.perInstallment), unit: 'ریال' },
        { label: 'تعداد صورت‌وضعیت', value: formatFa(result.paidInstallments, 0) },
        { label: 'جمع استهلاک‌شده', value: formatRial(result.recovered), unit: 'ریال' },
        { label: 'مانده پیش‌پرداخت', value: formatRial(result.remaining), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه استهلاک پیش‌پرداخت', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>استهلاک هر صورت‌وضعیت = مبلغ پیش‌پرداخت × درصد کسر ÷ ۱۰۰ یا مبلغ پیش‌پرداخت ÷ تعداد اقساط.</Note>
      <Field label="مبلغ پیش‌پرداخت (ریال)"><Input value={advanceAmount} onChangeText={setAdvanceAmount} /></Field>
      <Field label="روش استهلاک">
        <View className="flex-row gap-2">
          {(['percent', 'installments'] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setMode(item)}
              className={
                mode === item
                  ? 'flex-1 items-center rounded-xl bg-green-600 px-3 py-2.5'
                  : 'flex-1 items-center rounded-xl bg-gray-100 px-3 py-2.5 dark:bg-gray-800'
              }
            >
              <Text className={mode === item ? 'text-base font-bold text-white' : 'text-base font-semibold text-gray-700 dark:text-gray-300'}>
                {item === 'percent' ? 'درصدی' : 'تعداد اقساط'}
              </Text>
            </Pressable>
          ))}
        </View>
      </Field>
      {mode === 'percent' ? (
        <Field label="درصد کسر از هر صورت‌وضعیت (٪)"><Input value={deductPercent} onChangeText={setDeductPercent} /></Field>
      ) : (
        <Field label="تعداد اقساط"><Input value={installments} onChangeText={setInstallments} keyboardType="numeric" /></Field>
      )}
      <Field label="تعداد صورت‌وضعیت صادرشده"><Input value={paidInstallments} onChangeText={setPaidInstallments} keyboardType="numeric" /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۱۳. عیدی و سنوات ------------------------------ */

function EidiSenavatScreen({ toolId }: { toolId: string }) {
  const [monthlySalary, setMonthlySalary] = useState('100000000');
  const [workedMonths, setWorkedMonths] = useState('12');
  const [serviceYears, setServiceYears] = useState('3');
  const [eidiCap, setEidiCap] = useState('300000000');
  const [result, setResult] = useState<ReturnType<typeof eidiSenavat> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const salary = read(monthlySalary);
    const months = read(workedMonths);
    const years = read(serviceYears);
    const cap = read(eidiCap, 0);
    if ([salary, months, years, cap].some((value) => value === null)) {
      setResult(null);
      return setError('همه ورودی‌ها را عددی وارد کن.');
    }
    setResult(
      eidiSenavat({
        monthlySalary: salary as number,
        workedMonths: months as number,
        serviceYears: years as number,
        eidiCap: cap as number,
      })
    );
  };

  const rows = result
    ? [
        { label: 'حقوق ماهانه', value: formatRial(result.salary), unit: 'ریال' },
        { label: 'عیدی محاسبه‌شده', value: formatRial(result.eidi), unit: 'ریال' },
        ...(result.eidiCapped ? [{ label: 'عیدی بدون سقف', value: formatRial(result.rawEidi), unit: 'ریال' }] : []),
        { label: 'سنوات خدمت', value: formatRial(result.senavat), unit: 'ریال' },
        { label: 'جمع عیدی و سنوات', value: formatRial(result.total), unit: 'ریال' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه عیدی و سنوات', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>عیدی = حقوق ماهانه × ۲ × ماه‌های کارکرد ÷ ۱۲ (حداکثر تا سقف تعیین‌شده) ؛ سنوات = حقوق ماهانه × سال‌های سابقه.</Note>
      <Field label="حقوق ماهانه (ریال)"><Input value={monthlySalary} onChangeText={setMonthlySalary} /></Field>
      <Field label="ماه‌های کارکرد در سال"><Input value={workedMonths} onChangeText={setWorkedMonths} keyboardType="numeric" /></Field>
      <Field label="سابقه کار (سال)"><Input value={serviceYears} onChangeText={setServiceYears} /></Field>
      <Field label="سقف عیدی (ریال)" hint="۰ یعنی بدون سقف"><Input value={eidiCap} onChangeText={setEidiCap} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

/* ------------------------------ ۱۴. مانده مرخصی ------------------------------ */

function LeaveBalanceScreen({ toolId }: { toolId: string }) {
  const [perYear, setPerYear] = useState('26');
  const [serviceYears, setServiceYears] = useState('3');
  const [serviceMonths, setServiceMonths] = useState('0');
  const [usedDays, setUsedDays] = useState('10');
  const [result, setResult] = useState<ReturnType<typeof leaveBalance> | null>(null);
  const [error, setError] = useState('');
  const { printing, exportPdf } = usePdf(toolId);

  const calculate = () => {
    setError('');
    const values = [read(perYear), read(serviceYears), read(serviceMonths), read(usedDays)];
    if (values.some((value) => value === null)) {
      setResult(null);
      return setError('همه ورودی‌ها را عددی وارد کن.');
    }
    setResult(
      leaveBalance({
        accruedDaysPerYear: values[0] as number,
        serviceYears: values[1] as number,
        serviceMonths: values[2] as number,
        usedDays: values[3] as number,
      })
    );
  };

  const rows = result
    ? [
        { label: 'استحقاق کل', value: formatFa(result.entitlement, 2), unit: 'روز' },
        { label: 'مرخصی مصرف‌شده', value: formatFa(result.used, 2), unit: 'روز' },
        { label: 'مانده مرخصی', value: formatFa(result.remaining, 2), unit: 'روز' },
      ]
    : [];

  return (
    <ToolFrame
      toolId={toolId}
      printing={printing}
      onPdf={() =>
        void exportPdf(
          result
            ? { title: 'محاسبه مانده مرخصی', sections: [{ title: 'نتیجه', rows: rowsToReportRows(rows) }] }
            : null
        )
      }
    >
      <Note>استحقاق = مرخصی سالانه × سال‌های سابقه + مرخصی سالانه × ماه‌های اضافه ÷ ۱۲ ؛ مانده = استحقاق − مرخصی مصرف‌شده.</Note>
      <Field label="مرخصی استحقاقی سالانه (روز)" hint="پیش‌فرض ۲۶ روز"><Input value={perYear} onChangeText={setPerYear} /></Field>
      <Field label="سابقه کار (سال)"><Input value={serviceYears} onChangeText={setServiceYears} /></Field>
      <Field label="ماه‌های اضافه (۰ تا ۱۲)"><Input value={serviceMonths} onChangeText={setServiceMonths} /></Field>
      <Field label="مرخصی مصرف‌شده (روز)"><Input value={usedDays} onChangeText={setUsedDays} /></Field>
      <PrimaryButton label="محاسبه" onPress={calculate} />
      <ErrorBox message={error} />
      {result ? <ResultBox rows={rows} /> : null}
    </ToolFrame>
  );
}

const SCREENS: Record<string, React.ComponentType<{ toolId: string }>> = {
  'financial.contract-percent': ContractPercentScreen,
  'financial.insurance': InsuranceScreen,
  'financial.clearance': ClearanceScreen,
  'financial.petty-cash': PettyCashScreen,
  'financial.contract-deadlines': ContractDeadlinesScreen,
  'financial.obligations-calendar': ObligationsCalendarScreen,
  'financial.contract-calculator': ContractCalculatorScreen,
  'financial.percent-analysis': PercentAnalysisScreen,
  'financial.warehouse': WarehouseScreen,
  'financial.contract-adjustment': ContractAdjustmentScreen,
  'financial.advance-payment': AdvancePaymentScreen,
  'financial.advance-depreciation': AdvanceDepreciationScreen,
  'financial.eidi-senavat': EidiSenavatScreen,
  'financial.leave-balance': LeaveBalanceScreen,
};

export default function FinancialToolScreen({ toolId }: { toolId: string }) {
  const Screen = SCREENS[toolId];
  if (!Screen) return null;
  return <Screen toolId={toolId} />;
}
