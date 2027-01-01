import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, ShieldAlert } from 'lucide-react';
import { fetchLoginAttempts } from '../../services/admin.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../../utils/format.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useToast } from '../../hooks/useToast.js';

const PAGE_SIZE = 20;

const OUTCOME_LABELS = {
  PENDING: 'در انتظار تأیید',
  SUCCESS: 'موفق',
  FAILED: 'ناموفق',
  REJECTED: 'رد شده',
};

const ACTION_LABELS = {
  LOGIN_INIT: 'درخواست ورود بدون رمز',
  LOGIN_REJECTED: 'رد درخواست ورود',
  LOGIN_FAILED: 'تلاش ناموفق ورود',
  SECURITY_ANSWER_FAILED: 'پاسخ نادرست سوال امنیتی',
  SECURITY_ANSWER_VERIFIED: 'تأیید با سوال امنیتی',
  ACTIVATION_FAILED: 'تلاش ناموفق فعال‌سازی',
  RECOVERY_FAILED: 'تلاش ناموفق بازیابی',
  PHONE_LOGIN_FAILED: 'تلاش ناموفق ورود با رمز',
};

export default function AuthAttempts() {
  const toast = useToast();
  const [identifier, setIdentifier] = useState('');
  const debouncedIdentifier = useDebounce(identifier.trim(), 350);
  const [outcome, setOutcome] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLoginAttempts({
        page,
        limit: PAGE_SIZE,
        ...(debouncedIdentifier ? { identifier: debouncedIdentifier } : {}),
        ...(outcome ? { outcome } : {}),
      });
      setItems(res.items);
      setSummary(res.summary);
      setMeta({
        page: Number(res.meta?.page ?? 1),
        limit: Number(res.meta?.limit ?? PAGE_SIZE),
        total: Number(res.meta?.total ?? res.items.length),
        totalPages: Number(res.meta?.totalPages ?? 1),
      });
    } catch (error) {
      toast.error(getErrorMessage(error, 'دریافت درخواست‌های ورود انجام نشد.'));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedIdentifier, outcome, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [debouncedIdentifier, outcome]);

  return (
    <main dir="rtl" className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">درخواست‌های ورود</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          درخواست‌های ورود بدون رمز، درخواست‌های رد شده و تلاش‌های ناموفق به همراه شناسه حساب و شماره موبایل
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="relative">
            <span className="mb-1 block text-xs font-medium text-slate-500">شناسه حساب یا شماره موبایل</span>
            <Search className="pointer-events-none absolute end-3 top-[2.65rem] size-4 text-slate-400" />
            <input
              type="search"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="مثلاً 09121234567"
              dir="ltr"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pe-10 ps-3 text-left text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-500">نتیجه</span>
            <select
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">همه</option>
              <option value="PENDING">در انتظار تأیید</option>
              <option value="SUCCESS">موفق</option>
              <option value="FAILED">ناموفق</option>
              <option value="REJECTED">رد شده</option>
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <ShieldAlert className="size-5 text-violet-600" />
          <h2 className="font-bold text-slate-900 dark:text-white">خلاصه بر اساس حساب</h2>
        </div>
        {summary.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">موردی ثبت نشده است.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">شناسه حساب</th>
                  <th className="px-5 py-3 font-semibold">شماره موبایل</th>
                  <th className="px-5 py-3 font-semibold">تعداد کل</th>
                  <th className="px-5 py-3 font-semibold">ناموفق</th>
                  <th className="px-5 py-3 font-semibold">رد شده</th>
                  <th className="px-5 py-3 font-semibold">در انتظار</th>
                  <th className="px-5 py-3 font-semibold">موفق</th>
                  <th className="px-5 py-3 font-semibold">آخرین درخواست</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.map((row, index) => (
                  <tr key={`${row.identifier || row.phoneNumber || 'unknown'}-${index}`} className="text-slate-700 dark:text-slate-200">
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs">{row.identifier || '—'}</td>
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs">{row.phoneNumber || '—'}</td>
                    <td className="px-5 py-3 font-bold">{toPersianDigits(row.total)}</td>
                    <td className="px-5 py-3 text-red-600 dark:text-red-400">{toPersianDigits(row.failed)}</td>
                    <td className="px-5 py-3 text-amber-600 dark:text-amber-400">{toPersianDigits(row.rejected)}</td>
                    <td className="px-5 py-3">{toPersianDigits(row.pending)}</td>
                    <td className="px-5 py-3 text-emerald-600 dark:text-emerald-400">{toPersianDigits(row.success)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {row.lastRequestAt ? formatJalaliDate(row.lastRequestAt, { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="font-bold text-slate-900 dark:text-white">جزئیات درخواست‌ها</h2>
          <span className="text-xs text-slate-500">{toPersianDigits(meta.total)} مورد</span>
        </div>
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">موردی مطابق فیلترها پیدا نشد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">زمان</th>
                  <th className="px-5 py-3 font-semibold">شناسه حساب</th>
                  <th className="px-5 py-3 font-semibold">شماره موبایل</th>
                  <th className="px-5 py-3 font-semibold">اقدام</th>
                  <th className="px-5 py-3 font-semibold">نتیجه</th>
                  <th className="px-5 py-3 font-semibold">IP</th>
                  <th className="px-5 py-3 font-semibold">دلیل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((row) => (
                  <tr key={row.id} className="text-slate-700 dark:text-slate-200">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {formatJalaliDate(row.createdAt, { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs">{row.identifier || '—'}</td>
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs">{row.phoneNumber || '—'}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs">{ACTION_LABELS[row.action] || row.action}</td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                        row.outcome === 'FAILED' || row.outcome === 'REJECTED'
                          ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                          : row.outcome === 'SUCCESS'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}>
                        {OUTCOME_LABELS[row.outcome] || row.outcome}
                      </span>
                    </td>
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs text-slate-500">{row.ip || '—'}</td>
                    <td dir="ltr" className="px-5 py-3 text-right font-mono text-xs text-slate-500">{row.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <footer className="flex items-center justify-between border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          <span className="text-xs text-slate-500">
            صفحه {toPersianDigits(meta.page)} از {toPersianDigits(Math.max(1, meta.totalPages))}
          </span>
          <nav className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((v) => Math.max(1, v - 1))}
              aria-label="صفحه قبل"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages || loading}
              onClick={() => setPage((v) => Math.min(meta.totalPages, v + 1))}
              aria-label="صفحه بعد"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-30 dark:border-slate-700 dark:text-slate-300"
            >
              <ChevronLeft className="size-4" />
            </button>
          </nav>
        </footer>
      </section>
    </main>
  );
}
