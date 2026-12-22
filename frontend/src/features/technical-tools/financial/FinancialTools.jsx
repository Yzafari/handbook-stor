import { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Plus, Trash2 } from 'lucide-react';

import Button from '../../../components/ui/Button.jsx';
import { parseNumber } from '../utils/numberInput.ts';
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
} from './financialMath.js';

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

function ResultRow({ label, value, unit }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2.5 last:border-b-0 dark:border-slate-800">
      <span className="text-sm text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-sm font-bold text-slate-900 dark:text-slate-100" dir="ltr">
        {value}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
  );
}

function ResultBox({ title = 'نتیجه', children }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="mb-2 text-base font-bold text-slate-900 dark:text-white">{title}</h3>
      {children}
    </div>
  );
}

function ErrorBox({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
      {children}
    </p>
  );
}

function read(value, fallback = null) {
  const parsed = parseNumber(String(value ?? ''));
  return parsed === null ? fallback : parsed;
}

function useLocalState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage may be unavailable.
    }
  }, [key, value]);
  return [value, setValue];
}

/* ------------------------------ ۱. درصد پلوس/مینوس قرارداد ------------------------------ */
export function ContractPercentTool() {
  const [amount, setAmount] = useState('1000000000');
  const [percent, setPercent] = useState('10');
  const [mode, setMode] = useState('plus');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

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

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        مبلغ پلوس یا مینوس = مبلغ قرارداد × درصد ÷ ۱۰۰ ؛ مبلغ جدید = مبلغ قرارداد ± مبلغ پلوس یا مینوس.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="مبلغ قرارداد (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد (٪)">
          <input className={inputClass} value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="نوع تغییر">
          <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="plus">پلوس (افزایش)</option>
            <option value="minus">مینوس (کاهش)</option>
          </select>
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ قرارداد" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label="درصد اعمال‌شده" value={formatFa(result.percent, 2)} unit="٪" />
          <ResultRow label={result.mode === 'minus' ? 'مبلغ مینوس' : 'مبلغ پلوس'} value={formatRial(result.delta)} unit="ریال" />
          <ResultRow label="مبلغ جدید قرارداد" value={formatRial(result.newAmount)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۲. سهم بیمه کارفرما و کارگر ------------------------------ */
export function InsuranceTool() {
  const [baseSalary, setBaseSalary] = useState('100000000');
  const [employerRate, setEmployerRate] = useState('23');
  const [workerRate, setWorkerRate] = useState('7');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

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

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        سهم کارفرما = مبنای بیمه × ۲۳٪ (شامل ۳٪ بیمه بیکاری) ؛ سهم کارگر = مبنای بیمه × ۷٪ ؛ جمع = ۳۰٪ مبنای بیمه. درصدها قابل تغییر است.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="مبنای بیمه ماهانه (ریال)">
          <input className={inputClass} value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد سهم کارفرما (٪)">
          <input className={inputClass} value={employerRate} onChange={(e) => setEmployerRate(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد سهم کارگر (٪)">
          <input className={inputClass} value={workerRate} onChange={(e) => setWorkerRate(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبنای بیمه" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label={`سهم کارفرما (${formatFa(result.employerRate, 2)}٪)`} value={formatRial(result.employer)} unit="ریال" />
          <ResultRow label={`سهم کارگر (${formatFa(result.workerRate, 2)}٪)`} value={formatRial(result.worker)} unit="ریال" />
          <ResultRow label={`جمع بیمه (${formatFa(result.totalRate, 2)}٪)`} value={formatRial(result.total)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۳. مفاصاحساب قرارداد ------------------------------ */
export function ClearanceTool() {
  const [amount, setAmount] = useState('1000000000');
  const [insurancePercent, setInsurancePercent] = useState('16.67');
  const [taxPercent, setTaxPercent] = useState('5');
  const [municipalityPercent, setMunicipalityPercent] = useState('5');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const calculate = () => {
    setError('');
    const base = read(amount);
    const ins = read(insurancePercent);
    const tax = read(taxPercent);
    const mun = read(municipalityPercent);
    if ([base, ins, tax, mun].some((v) => v === null)) {
      setError('مبلغ قرارداد و درصدها را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(contractClearance({ amount: base, insurancePercent: ins, taxPercent: tax, municipalityPercent: mun }));
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        هر کسر = مبلغ قرارداد × درصد ÷ ۱۰۰ ؛ مفاصاحساب = مبلغ قرارداد − جمع کسور. درصدها بر اساس بخشنامه قابل تغییر است.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="مبلغ قرارداد (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد بیمه (٪)">
          <input className={inputClass} value={insurancePercent} onChange={(e) => setInsurancePercent(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد مالیات (٪)">
          <input className={inputClass} value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد عوارض شهرداری (٪)">
          <input className={inputClass} value={municipalityPercent} onChange={(e) => setMunicipalityPercent(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ قرارداد" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label="کسور بیمه" value={formatRial(result.insurance)} unit="ریال" />
          <ResultRow label="کسور مالیات" value={formatRial(result.tax)} unit="ریال" />
          <ResultRow label="کسور عوارض شهرداری" value={formatRial(result.municipality)} unit="ریال" />
          <ResultRow label="جمع کسور" value={formatRial(result.deductions)} unit="ریال" />
          <ResultRow label="مبلغ مفاصاحساب (خالص)" value={formatRial(result.net)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۴. مدیریت تنخواه ------------------------------ */
export function PettyCashTool() {
  const [initial, setInitial] = useLocalState('gridhand.pettycash.initial', '50000000');
  const [expenses, setExpenses] = useLocalState('gridhand.pettycash.expenses', []);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const summary = useMemo(() => pettyCashSummary(read(initial, 0), expenses), [initial, expenses]);

  const addExpense = () => {
    setError('');
    const value = read(amount);
    if (!title.trim()) {
      setError('عنوان هزینه را وارد کن.');
      return;
    }
    if (value === null || value <= 0) {
      setError('مبلغ هزینه باید عددی بزرگ‌تر از صفر باشد.');
      return;
    }
    setExpenses((list) => [...list, { id: `${Date.now()}`, title: title.trim(), amount: value }]);
    setTitle('');
    setAmount('');
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        مبلغ تنخواه را ثبت کن، هزینه‌ها را یک‌به‌یک کسر کن و باقی‌مانده تنخواه را ببین. اطلاعات روی همین دستگاه ذخیره می‌شود.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="مبلغ تنخواه (ریال)">
          <input className={inputClass} value={initial} onChange={(e) => setInitial(e.target.value)} inputMode="decimal" />
        </Field>
        <div className="flex items-end">
          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800/60">
            <span className="text-xs text-slate-500 dark:text-slate-400">باقی‌مانده تنخواه</span>
            <p className={`text-lg font-extrabold ${summary.remaining < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`} dir="ltr">
              {formatRial(summary.remaining)} ریال
            </p>
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <Field label="عنوان هزینه">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً کرایه خودرو" />
        </Field>
        <Field label="مبلغ هزینه (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Button type="button" onClick={addExpense}>
          <Plus className="size-4" /> ثبت هزینه
        </Button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">ردیف</th>
              <th className="px-3 py-2">عنوان هزینه</th>
              <th className="px-3 py-2">مبلغ (ریال)</th>
              <th className="px-3 py-2">حذف</th>
            </tr>
          </thead>
          <tbody>
            {expenses.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">هزینه‌ای ثبت نشده است.</td></tr>
            ) : (
              expenses.map((item, index) => (
                <tr key={item.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2">{formatFa(index + 1, 0)}</td>
                  <td className="px-3 py-2">{item.title}</td>
                  <td className="px-3 py-2 font-bold">{formatRial(item.amount)}</td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => setExpenses((list) => list.filter((row) => row.id !== item.id))} aria-label="حذف" className="text-red-600">
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ResultBox>
        <ResultRow label="مبلغ تنخواه" value={formatRial(summary.initial)} unit="ریال" />
        <ResultRow label="جمع هزینه‌ها" value={formatRial(summary.totalExpenses)} unit="ریال" />
        <ResultRow label="باقی‌مانده" value={formatRial(summary.remaining)} unit="ریال" />
      </ResultBox>
    </div>
  );
}

/* ------------------------------ آلارم مشترک سررسید و تعهدات ------------------------------ */
function useReminderAlarm(storageKey, entries, permission) {
  const today = new Date();
  const alarms = entries
    .map((entry) => {
      const days = daysUntil(entry.date, today);
      return { ...entry, days, status: deadlineStatus(days, entry.reminderDays ?? 7) };
    })
    .filter((entry) => entry.status.alarm)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  useEffect(() => {
    if (alarms.length === 0) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    const dayKey = new Date().toISOString().slice(0, 10);
    const seenKey = `${storageKey}.notified`;
    let seen = {};
    try {
      seen = JSON.parse(window.localStorage.getItem(seenKey) || '{}');
    } catch {
      seen = {};
    }
    let changed = false;
    alarms.forEach((item) => {
      const key = `${item.id}-${dayKey}`;
      if (seen[key]) return;
      seen[key] = true;
      changed = true;
      try {
        new window.Notification(`آلارم: ${item.title}`, { body: item.status.label });
      } catch {
        // Notification may fail silently.
      }
    });
    if (changed) {
      try {
        window.localStorage.setItem(seenKey, JSON.stringify(seen));
      } catch {
        // ignore
      }
    }
  }, [alarms.map((a) => `${a.id}-${a.days}`).join('|'), storageKey, permission]);

  return alarms;
}

function AlarmBanner({ alarms, onEnable, canAsk }) {
  if (alarms.length === 0) return null;
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-extrabold text-amber-800 dark:text-amber-200">
          <BellRing className="size-4" /> آلارم فعال ({formatFa(alarms.length, 0)} مورد)
        </p>
        {canAsk && (
          <button type="button" onClick={onEnable} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">
            <Bell className="size-3.5" /> فعال‌سازی آلارم مرورگر
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-1 text-sm text-amber-900 dark:text-amber-100">
        {alarms.map((item) => (
          <li key={item.id}>· {item.title} — {item.date} — {item.status.label}</li>
        ))}
      </ul>
    </div>
  );
}

function useNotificationPermission() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState(supported ? window.Notification.permission : 'unsupported');
  useEffect(() => {
    if (!supported) return;
    setPermission(window.Notification.permission);
  }, [supported]);
  const enable = () => {
    if (!supported) return;
    window.Notification.requestPermission()
      .then((value) => setPermission(value))
      .catch(() => setPermission(window.Notification.permission));
  };
  return { permission, canAsk: supported && permission === 'default', enable };
}

/* ------------------------------ ۵. مدیریت سررسید قراردادها ------------------------------ */
export function ContractDeadlinesTool() {
  const [items, setItems] = useLocalState('gridhand.contract-deadlines', []);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [reminderDays, setReminderDays] = useState('7');
  const [error, setError] = useState('');
  const { permission, canAsk, enable } = useNotificationPermission();
  const alarms = useReminderAlarm('gridhand.contract-deadlines', items, permission);

  const add = () => {
    setError('');
    if (!title.trim()) return setError('عنوان قرارداد را وارد کن.');
    if (!date) return setError('تاریخ سررسید را وارد کن.');
    setItems((list) => [...list, { id: `${Date.now()}`, title: title.trim(), date, reminderDays: read(reminderDays, 7) }]);
    setTitle('');
    setDate('');
  };

  const today = new Date();
  const rows = items
    .map((item) => ({ ...item, days: daysUntil(item.date, today), status: deadlineStatus(daysUntil(item.date, today), item.reminderDays ?? 7) }))
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        سررسید قراردادها را ثبت کن. آلارم برای قراردادهای گذشته یا نزدیک به سررسید (بر اساس روز یادآوری) نمایش داده می‌شود.
      </p>
      <AlarmBanner alarms={alarms} canAsk={canAsk} onEnable={enable} />
      <div className="grid gap-4 sm:grid-cols-4 sm:items-end">
        <Field label="عنوان قرارداد">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً قرارداد خط ۲۰ کیلوولت" />
        </Field>
        <Field label="تاریخ سررسید">
          <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="یادآوری چند روز قبل">
          <input className={inputClass} value={reminderDays} onChange={(e) => setReminderDays(e.target.value)} inputMode="numeric" />
        </Field>
        <Button type="button" onClick={add}>
          <Plus className="size-4" /> افزودن سررسید
        </Button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">عنوان قرارداد</th>
              <th className="px-3 py-2">تاریخ سررسید</th>
              <th className="px-3 py-2">وضعیت</th>
              <th className="px-3 py-2">حذف</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">سررسیدی ثبت نشده است.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 font-bold">{row.title}</td>
                  <td className="px-3 py-2" dir="ltr">{row.date}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      row.status.key === 'overdue' ? 'bg-red-100 text-red-700'
                        : row.status.key === 'today' || row.status.key === 'soon' ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}>{row.status.label}</span>
                  </td>
                  <td className="px-3 py-2">
                    <button type="button" aria-label="حذف" onClick={() => setItems((list) => list.filter((item) => item.id !== row.id))} className="text-red-600">
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------ ۶. تقویم تعهدات ------------------------------ */
export function ObligationsCalendarTool() {
  const [items, setItems] = useLocalState('gridhand.obligations', []);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [reminderDays, setReminderDays] = useState('3');
  const [error, setError] = useState('');
  const { permission, canAsk, enable } = useNotificationPermission();
  const alarms = useReminderAlarm('gridhand.obligations', items, permission);

  const add = () => {
    setError('');
    if (!title.trim()) return setError('عنوان تعهد را وارد کن.');
    if (!date) return setError('تاریخ تعهد را وارد کن.');
    setItems((list) => [...list, { id: `${Date.now()}`, title: title.trim(), date, note: note.trim(), reminderDays: read(reminderDays, 3) }]);
    setTitle('');
    setDate('');
    setNote('');
  };

  const today = new Date();
  const rows = items
    .map((item) => ({ ...item, days: daysUntil(item.date, today), status: deadlineStatus(daysUntil(item.date, today), item.reminderDays ?? 3) }))
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        تعهدها و کارهای دارای تاریخ را ثبت کن و آلارم یادآوری بگیر. تقویم بر اساس تاریخ مرتب می‌شود.
      </p>
      <AlarmBanner alarms={alarms} canAsk={canAsk} onEnable={enable} />
      <div className="grid gap-4 sm:grid-cols-5 sm:items-end">
        <Field label="عنوان تعهد">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً ارسال صورت‌وضعیت" />
        </Field>
        <Field label="تاریخ">
          <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="یادآوری چند روز قبل">
          <input className={inputClass} value={reminderDays} onChange={(e) => setReminderDays(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="توضیح (اختیاری)">
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Button type="button" onClick={add}>
          <Plus className="size-4" /> افزودن تعهد
        </Button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.length === 0 ? (
          <p className="col-span-full rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-400 dark:bg-slate-800/60">تعهدی ثبت نشده است.</p>
        ) : (
          rows.map((row) => {
            const d = new Date(`${row.date}T00:00:00`);
            const day = Number.isNaN(d.getTime()) ? '—' : formatFa(d.getDate(), 0);
            const month = Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('fa-IR', { month: 'long' }).format(d);
            return (
              <div key={row.id} className={`rounded-2xl border p-4 ${
                row.status.key === 'overdue' ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/30'
                  : row.status.key === 'today' || row.status.key === 'soon' ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-extrabold text-slate-900 dark:text-white">{row.title}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{day} {month} · <span dir="ltr">{row.date}</span></p>
                  </div>
                  <button type="button" aria-label="حذف" onClick={() => setItems((list) => list.filter((item) => item.id !== row.id))} className="text-red-600">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {row.note && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{row.note}</p>}
                <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">{row.status.label}</p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ------------------------------ ۷. محاسبه‌گر قراردادها ------------------------------ */
export function ContractCalculatorTool() {
  const [amount, setAmount] = useState('1000000000');
  const [insurancePercent, setInsurancePercent] = useState('10');
  const [taxPercent, setTaxPercent] = useState('5');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const calculate = () => {
    setError('');
    const base = read(amount);
    const ins = read(insurancePercent);
    const tax = read(taxPercent);
    if ([base, ins, tax].some((v) => v === null)) {
      setError('مبلغ قرارداد و درصدها را عددی وارد کن.');
      setResult(null);
      return;
    }
    setResult(contractCalculator({ amount: base, insurancePercent: ins, taxPercent: tax }));
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        مبلغ بیمه = مبلغ قرارداد × درصد بیمه ÷ ۱۰۰ ؛ مبلغ مالیات = مبلغ قرارداد × درصد مالیات ÷ ۱۰۰ ؛ باقی‌مانده = مبلغ قرارداد − بیمه − مالیات.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="مبلغ قرارداد (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد بیمه (٪)">
          <input className={inputClass} value={insurancePercent} onChange={(e) => setInsurancePercent(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد مالیات (٪)">
          <input className={inputClass} value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ قرارداد" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label="مبلغ بیمه" value={formatRial(result.insurance)} unit="ریال" />
          <ResultRow label="مبلغ مالیات" value={formatRial(result.tax)} unit="ریال" />
          <ResultRow label="جمع کسور" value={formatRial(result.deductions)} unit="ریال" />
          <ResultRow label="باقی‌مانده مبلغ قرارداد" value={formatRial(result.remaining)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۸. تحلیل درصدها ------------------------------ */
export function PercentAnalysisTool() {
  const [total, setTotal] = useState('1000000000');
  const [items, setItems] = useState([
    { id: 1, label: 'تجهیزات', percent: '40' },
    { id: 2, label: 'دستمزد', percent: '35' },
    { id: 3, label: 'سربار', percent: '25' },
  ]);
  const [oldValue, setOldValue] = useState('');
  const [newValue, setNewValue] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const update = (id, key, value) => setItems((list) => list.map((item) => (item.id === id ? { ...item, [key]: value } : item)));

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
      .map((item) => ({ label: item.label.trim() || 'بدون عنوان', percent: read(item.percent, 0) }));
    setResult(percentAnalysis({ total: base, items: parsedItems, oldValue: read(oldValue, 0), newValue: read(newValue, 0) }));
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        سهم هر جزء = مبلغ کل × درصد ÷ ۱۰۰ ؛ درصد تغییر = (مقدار جدید − مقدار قدیم) ÷ مقدار قدیم × ۱۰۰.
      </p>
      <Field label="مبلغ کل (ریال)">
        <input className={inputClass} value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" />
      </Field>
      <div className="space-y-2">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">اجزای درصدی</p>
        {items.map((item) => (
          <div key={item.id} className="grid gap-2 sm:grid-cols-[1fr_160px_auto] sm:items-end">
            <Field label="عنوان"><input className={inputClass} value={item.label} onChange={(e) => update(item.id, 'label', e.target.value)} /></Field>
            <Field label="درصد (٪)"><input className={inputClass} value={item.percent} onChange={(e) => update(item.id, 'percent', e.target.value)} inputMode="decimal" /></Field>
            <button type="button" aria-label="حذف" onClick={() => setItems((list) => list.filter((row) => row.id !== item.id))} className="mb-2 text-red-600">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setItems((list) => [...list, { id: Date.now(), label: '', percent: '' }])}>
          <Plus className="size-4" /> افزودن جزء
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="مقدار قدیم (اختیاری)"><input className={inputClass} value={oldValue} onChange={(e) => setOldValue(e.target.value)} inputMode="decimal" /></Field>
        <Field label="مقدار جدید (اختیاری)"><input className={inputClass} value={newValue} onChange={(e) => setNewValue(e.target.value)} inputMode="decimal" /></Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ کل" value={formatRial(result.total)} unit="ریال" />
          {result.rows.map((row, index) => (
            <ResultRow key={`${row.label}-${index}`} label={`${row.label} (${formatFa(row.percent, 2)}٪)`} value={formatRial(row.amount)} unit="ریال" />
          ))}
          <ResultRow label="جمع درصدها" value={formatFa(result.sumPercent, 2)} unit="٪" />
          <ResultRow label="تغییر مقدار" value={formatRial(result.change)} />
          <ResultRow label="درصد تغییر" value={result.changePercent === null ? '—' : `${formatFa(result.changePercent, 2)}٪`} />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۹. انبار و تدارکات ------------------------------ */
export function WarehouseTool() {
  const [items, setItems] = useLocalState('gridhand.warehouse', []);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('عدد');
  const [incoming, setIncoming] = useState('');
  const [outgoing, setOutgoing] = useState('0');
  const [unitPrice, setUnitPrice] = useState('');
  const [error, setError] = useState('');

  const summary = useMemo(() => warehouseSummary(items), [items]);

  const add = () => {
    setError('');
    if (!name.trim()) return setError('نام کالا را وارد کن.');
    const inValue = read(incoming);
    const outValue = read(outgoing, 0);
    const price = read(unitPrice, 0);
    if (inValue === null || outValue === null || price === null) return setError('تعداد و قیمت را عددی وارد کن.');
    setItems((list) => [...list, { id: `${Date.now()}`, name: name.trim(), unit, incoming: inValue, outgoing: outValue, unitPrice: price }]);
    setName('');
    setIncoming('');
    setOutgoing('0');
    setUnitPrice('');
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        موجودی هر قلم = ورود − خروج ؛ ارزش موجودی = موجودی × قیمت واحد. اطلاعات روی همین دستگاه ذخیره می‌شود.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        <Field label="نام کالا"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="واحد"><input className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)} /></Field>
        <Field label="تعداد ورود"><input className={inputClass} value={incoming} onChange={(e) => setIncoming(e.target.value)} inputMode="decimal" /></Field>
        <Field label="تعداد خروج"><input className={inputClass} value={outgoing} onChange={(e) => setOutgoing(e.target.value)} inputMode="decimal" /></Field>
        <Field label="قیمت واحد (ریال)"><input className={inputClass} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} inputMode="decimal" /></Field>
        <Button type="button" onClick={add}><Plus className="size-4" /> ثبت کالا</Button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2">کالا</th>
              <th className="px-3 py-2">واحد</th>
              <th className="px-3 py-2">ورود</th>
              <th className="px-3 py-2">خروج</th>
              <th className="px-3 py-2">موجودی</th>
              <th className="px-3 py-2">قیمت واحد</th>
              <th className="px-3 py-2">ارزش موجودی</th>
              <th className="px-3 py-2">حذف</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-4 text-center text-slate-400">کالایی ثبت نشده است.</td></tr>
            ) : (
              summary.rows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 font-bold">{row.name}</td>
                  <td className="px-3 py-2">{row.unit}</td>
                  <td className="px-3 py-2">{formatFa(row.incoming, 2)}</td>
                  <td className="px-3 py-2">{formatFa(row.outgoing, 2)}</td>
                  <td className={`px-3 py-2 font-bold ${row.stock < 0 ? 'text-red-600' : ''}`}>{formatFa(row.stock, 2)}</td>
                  <td className="px-3 py-2">{formatRial(row.unitPrice)}</td>
                  <td className="px-3 py-2 font-bold">{formatRial(row.value)}</td>
                  <td className="px-3 py-2">
                    <button type="button" aria-label="حذف" onClick={() => setItems((list) => list.filter((item) => item.id !== row.id))} className="text-red-600">
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ResultBox>
        <ResultRow label="تعداد اقلام" value={formatFa(summary.count, 0)} />
        <ResultRow label="جمع موجودی" value={formatFa(summary.totalStock, 2)} />
        <ResultRow label="ارزش کل انبار" value={formatRial(summary.totalValue)} unit="ریال" />
      </ResultBox>
    </div>
  );
}

/* ------------------------------ ۱۰. تعدیل قراردادها ------------------------------ */
export function ContractAdjustmentTool() {
  const [mode, setMode] = useState('index');
  const [amount, setAmount] = useState('1000000000');
  const [oldIndex, setOldIndex] = useState('100');
  const [newIndex, setNewIndex] = useState('125');
  const [coefficient, setCoefficient] = useState('1.25');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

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

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        ضریب تعدیل = شاخص جدید ÷ شاخص قدیم ؛ مبلغ تعدیل‌شده = مبلغ قرارداد × ضریب تعدیل ؛ مبلغ تعدیل = مبلغ تعدیل‌شده − مبلغ قرارداد.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="مبلغ قرارداد (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="روش محاسبه">
          <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="index">شاخص قدیم و جدید</option>
            <option value="coefficient">ضریب تعدیل مستقیم</option>
          </select>
        </Field>
        {mode === 'index' ? (
          <>
            <Field label="شاخص قدیم"><input className={inputClass} value={oldIndex} onChange={(e) => setOldIndex(e.target.value)} inputMode="decimal" /></Field>
            <Field label="شاخص جدید"><input className={inputClass} value={newIndex} onChange={(e) => setNewIndex(e.target.value)} inputMode="decimal" /></Field>
          </>
        ) : (
          <Field label="ضریب تعدیل"><input className={inputClass} value={coefficient} onChange={(e) => setCoefficient(e.target.value)} inputMode="decimal" /></Field>
        )}
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ قرارداد" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label="ضریب تعدیل" value={formatFa(result.factor, 4)} />
          <ResultRow label="مبلغ تعدیل" value={formatRial(result.adjustment)} unit="ریال" />
          <ResultRow label="مبلغ تعدیل‌شده" value={formatRial(result.adjusted)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۱۱. پیش‌پرداخت ------------------------------ */
export function AdvancePaymentTool() {
  const [amount, setAmount] = useState('1000000000');
  const [percent, setPercent] = useState('20');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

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

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        مبلغ پیش‌پرداخت = مبلغ قرارداد × درصد پیش‌پرداخت ÷ ۱۰۰ ؛ باقی‌مانده = مبلغ قرارداد − مبلغ پیش‌پرداخت.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="مبلغ قرارداد (ریال)">
          <input className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="درصد پیش‌پرداخت (٪)">
          <input className={inputClass} value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ قرارداد" value={formatRial(result.base)} unit="ریال" />
          <ResultRow label="درصد پیش‌پرداخت" value={formatFa(result.percent, 2)} unit="٪" />
          <ResultRow label="مبلغ پیش‌پرداخت" value={formatRial(result.advance)} unit="ریال" />
          <ResultRow label="باقی‌مانده قرارداد" value={formatRial(result.remaining)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۱۲. استهلاک پیش‌پرداخت ------------------------------ */
export function AdvanceDepreciationTool() {
  const [advanceAmount, setAdvanceAmount] = useState('200000000');
  const [mode, setMode] = useState('percent');
  const [deductPercent, setDeductPercent] = useState('20');
  const [installments, setInstallments] = useState('5');
  const [paidInstallments, setPaidInstallments] = useState('1');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const calculate = () => {
    setError('');
    const advance = read(advanceAmount);
    const paid = read(paidInstallments, 0);
    if (advance === null || paid === null) {
      setResult(null);
      return setError('مبلغ پیش‌پرداخت و تعداد صورت‌وضعیت را عددی وارد کن.');
    }
    if (mode === 'percent') {
      const dp = read(deductPercent);
      if (dp === null) {
        setResult(null);
        return setError('درصد استهلاک را عددی وارد کن.');
      }
      setResult(advanceDepreciation({ advanceAmount: advance, mode, deductPercent: dp, paidInstallments: paid }));
    } else {
      const count = read(installments);
      if (count === null || count <= 0) {
        setResult(null);
        return setError('تعداد اقساط باید عددی بزرگ‌تر از صفر باشد.');
      }
      setResult(advanceDepreciation({ advanceAmount: advance, mode, installments: count, paidInstallments: paid }));
    }
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        استهلاک هر صورت‌وضعیت = مبلغ پیش‌پرداخت × درصد استهلاک ÷ ۱۰۰ (یا مبلغ پیش‌پرداخت ÷ تعداد اقساط) ؛ مانده پیش‌پرداخت = پیش‌پرداخت − استهلاک‌شده.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="مبلغ پیش‌پرداخت (ریال)">
          <input className={inputClass} value={advanceAmount} onChange={(e) => setAdvanceAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="روش استهلاک">
          <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="percent">درصد از پیش‌پرداخت در هر صورت‌وضعیت</option>
            <option value="installments">تقسیم بر تعداد اقساط</option>
          </select>
        </Field>
        {mode === 'percent' ? (
          <Field label="درصد استهلاک هر بار (٪)">
            <input className={inputClass} value={deductPercent} onChange={(e) => setDeductPercent(e.target.value)} inputMode="decimal" />
          </Field>
        ) : (
          <Field label="تعداد اقساط">
            <input className={inputClass} value={installments} onChange={(e) => setInstallments(e.target.value)} inputMode="numeric" />
          </Field>
        )}
        <Field label="تعداد صورت‌وضعیت صادرشده">
          <input className={inputClass} value={paidInstallments} onChange={(e) => setPaidInstallments(e.target.value)} inputMode="numeric" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="مبلغ پیش‌پرداخت" value={formatRial(result.advance)} unit="ریال" />
          <ResultRow label="استهلاک هر صورت‌وضعیت" value={formatRial(result.perInstallment)} unit="ریال" />
          <ResultRow label="تعداد صورت‌وضعیت" value={formatFa(result.paidInstallments, 0)} />
          <ResultRow label="جمع استهلاک‌شده" value={formatRial(result.recovered)} unit="ریال" />
          <ResultRow label="مانده پیش‌پرداخت" value={formatRial(result.remaining)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۱۳. عیدی و سنوات ------------------------------ */
export function EidiSenavatTool() {
  const [monthlySalary, setMonthlySalary] = useState('100000000');
  const [workedMonths, setWorkedMonths] = useState('12');
  const [serviceYears, setServiceYears] = useState('3');
  const [eidiCap, setEidiCap] = useState('300000000');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const calculate = () => {
    setError('');
    const salary = read(monthlySalary);
    const months = read(workedMonths);
    const years = read(serviceYears);
    const cap = read(eidiCap, 0);
    if ([salary, months, years, cap].some((v) => v === null)) {
      setResult(null);
      return setError('همه ورودی‌ها را عددی وارد کن.');
    }
    setResult(eidiSenavat({ monthlySalary: salary, workedMonths: months, serviceYears: years, eidiCap: cap }));
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        عیدی = حقوق ماهانه × ۲ × ماه‌های کارکرد ÷ ۱۲ (حداکثر تا سقف تعیین‌شده) ؛ سنوات = حقوق ماهانه × سال‌های سابقه.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="حقوق ماهانه (ریال)">
          <input className={inputClass} value={monthlySalary} onChange={(e) => setMonthlySalary(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="ماه‌های کارکرد در سال">
          <input className={inputClass} value={workedMonths} onChange={(e) => setWorkedMonths(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="سابقه کار (سال)">
          <input className={inputClass} value={serviceYears} onChange={(e) => setServiceYears(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="سقف عیدی (ریال)" hint="۰ یعنی بدون سقف">
          <input className={inputClass} value={eidiCap} onChange={(e) => setEidiCap(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="حقوق ماهانه" value={formatRial(result.salary)} unit="ریال" />
          <ResultRow label="عیدی محاسبه‌شده" value={formatRial(result.eidi)} unit="ریال" />
          {result.eidiCapped && <ResultRow label="عیدی بدون سقف" value={formatRial(result.rawEidi)} unit="ریال" />}
          <ResultRow label="سنوات خدمت" value={formatRial(result.senavat)} unit="ریال" />
          <ResultRow label="جمع عیدی و سنوات" value={formatRial(result.total)} unit="ریال" />
        </ResultBox>
      )}
    </div>
  );
}

/* ------------------------------ ۱۴. مانده مرخصی ------------------------------ */
export function LeaveBalanceTool() {
  const [perYear, setPerYear] = useState('26');
  const [serviceYears, setServiceYears] = useState('3');
  const [serviceMonths, setServiceMonths] = useState('0');
  const [usedDays, setUsedDays] = useState('10');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const calculate = () => {
    setError('');
    const values = [read(perYear), read(serviceYears), read(serviceMonths), read(usedDays)];
    if (values.some((v) => v === null)) {
      setResult(null);
      return setError('همه ورودی‌ها را عددی وارد کن.');
    }
    setResult(leaveBalance({ accruedDaysPerYear: values[0], serviceYears: values[1], serviceMonths: values[2], usedDays: values[3] }));
  };

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        استحقاق = مرخصی سالانه × سال‌های سابقه + مرخصی سالانه × ماه‌های اضافه ÷ ۱۲ ؛ مانده = استحقاق − مرخصی مصرف‌شده.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="مرخصی استحقاقی سالانه (روز)" hint="پیش‌فرض ۲۶ روز">
          <input className={inputClass} value={perYear} onChange={(e) => setPerYear(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="سابقه کار (سال)">
          <input className={inputClass} value={serviceYears} onChange={(e) => setServiceYears(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="ماه‌های اضافه (۰ تا ۱۲)">
          <input className={inputClass} value={serviceMonths} onChange={(e) => setServiceMonths(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label="مرخصی مصرف‌شده (روز)">
          <input className={inputClass} value={usedDays} onChange={(e) => setUsedDays(e.target.value)} inputMode="decimal" />
        </Field>
      </div>
      <Button type="button" onClick={calculate}>محاسبه</Button>
      <ErrorBox>{error}</ErrorBox>
      {result && (
        <ResultBox>
          <ResultRow label="استحقاق کل" value={formatFa(result.entitlement, 2)} unit="روز" />
          <ResultRow label="مرخصی مصرف‌شده" value={formatFa(result.used, 2)} unit="روز" />
          <ResultRow label="مانده مرخصی" value={formatFa(result.remaining, 2)} unit="روز" />
        </ResultBox>
      )}
    </div>
  );
}
