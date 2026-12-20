import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import { approveJobAd, listJobAds, rejectJobAd } from '../../services/job-ads.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, formatToman } from '../../utils/format.js';

const STATUS_OPTIONS = [
  ['', 'همه وضعیت‌ها'],
  ['PENDING', 'در انتظار تأیید'],
  ['APPROVED', 'تأییدشده'],
  ['REJECTED', 'ردشده'],
];

const STATUS_LABELS = {
  PENDING: 'در انتظار تأیید',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
};

const KIND_LABELS = {
  JOB_SEEKER: 'درخواست کار',
  CREDENTIAL_RENT: 'اجاره مدرک و سابقه کار',
};

function expectedAmount(ad) {
  if (ad.kind === 'JOB_SEEKER') {
    return ad.minSalary != null ? `${formatToman(ad.minSalary)} (حداقل حقوق)` : '—';
  }
  return ad.minPrice != null ? `${formatToman(ad.minPrice)} (حداقل قیمت)` : '—';
}

export default function JobAds() {
  const { showToast } = useToast();
  const [ads, setAds] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState(null);
  const [notes, setNotes] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setAds(await listJobAds(status || undefined));
    } catch (err) {
      const message = getErrorMessage(err, 'دریافت آگهی‌های کاری ناموفق بود.');
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [status, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (ad, action) => {
    if (pendingId) return;
    setPendingId(ad.id);
    try {
      const note = notes[ad.id]?.trim() || undefined;
      if (action === 'approve') {
        await approveJobAd(ad.id, note);
        showToast('آگهی تأیید شد و در بخش آگهی‌های کاری منتشر شد.', 'success');
      } else {
        await rejectJobAd(ad.id, note);
        showToast('آگهی رد شد.', 'success');
      }
      setNotes((current) => ({ ...current, [ad.id]: '' }));
      await load();
    } catch (err) {
      showToast(getErrorMessage(err, 'به‌روزرسانی وضعیت آگهی ناموفق بود.'), 'error');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">بازبینی آگهی‌های کاری</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            درخواست‌های کار و اجاره مدرک را بررسی و تأیید یا رد کنید. شماره تماس فقط در این صفحه دیده می‌شود.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="فیلتر وضعیت"
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value || 'all'} value={value}>{label}</option>
            ))}
          </select>
          <Button type="button" variant="secondary" loading={loading} onClick={load}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : ads.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          آگهی کاری یافت نشد.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">نوع آگهی</th>
                  <th className="px-4 py-3">نام و نام خانوادگی</th>
                  <th className="px-4 py-3">سن / شهر</th>
                  <th className="px-4 py-3">مدرک تحصیلی / فنی</th>
                  <th className="px-4 py-3">سابقه شغلی</th>
                  <th className="px-4 py-3">مبلغ درخواستی</th>
                  <th className="px-4 py-3">شماره تماس</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تاریخ ثبت</th>
                  <th className="px-4 py-3">یادداشت بازبینی</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ads.map((ad) => (
                  <tr key={ad.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-4 font-semibold text-slate-800 dark:text-slate-100">
                      {KIND_LABELS[ad.kind] ?? ad.kind}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-700 dark:text-slate-200">{ad.fullName}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                      {ad.age} سال · {ad.city}
                    </td>
                    <td className="max-w-xs px-4 py-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                      <p>{ad.education}</p>
                      {ad.technicalCert && <p className="mt-1 text-slate-500 dark:text-slate-400">{ad.technicalCert}</p>}
                    </td>
                    <td className="max-w-xs whitespace-pre-wrap break-words px-4 py-4 text-xs leading-5 text-slate-600 dark:text-slate-300">
                      {ad.workExperience}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                      {expectedAmount(ad)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <a
                        href={`tel:${ad.phone}`}
                        dir="ltr"
                        className="font-semibold text-violet-600 hover:underline dark:text-violet-300"
                      >
                        {ad.phone}
                      </a>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[ad.status] ?? STATUS_STYLES.PENDING}`}>
                        {STATUS_LABELS[ad.status] ?? ad.status ?? '—'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatJalaliDate(ad.createdAt)}
                    </td>
                    <td className="px-4 py-4">
                      {ad.reviewNote && (
                        <p className="mb-2 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">
                          {ad.reviewNote}
                        </p>
                      )}
                      <textarea
                        rows={2}
                        value={notes[ad.id] ?? ''}
                        onChange={(event) => setNotes((current) => ({ ...current, [ad.id]: event.target.value }))}
                        placeholder="یادداشت بازبینی (اختیاری)"
                        disabled={pendingId === ad.id}
                        className="w-48 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          className="text-xs"
                          loading={pendingId === ad.id}
                          disabled={ad.status === 'APPROVED'}
                          onClick={() => void review(ad, 'approve')}
                        >
                          تأیید
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          className="text-xs"
                          loading={pendingId === ad.id}
                          disabled={ad.status === 'REJECTED'}
                          onClick={() => void review(ad, 'reject')}
                        >
                          رد
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
