import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import {
  approveSafetyMessage,
  listSafetyMessages,
  rejectSafetyMessage,
} from '../../services/safety.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate } from '../../utils/format.js';

const STATUS_OPTIONS = [
  ['', 'همه وضعیت‌ها'],
  ['PENDING', 'در انتظار بازبینی'],
  ['APPROVED', 'تأییدشده'],
  ['REJECTED', 'ردشده'],
];

const STATUS_LABELS = {
  PENDING: 'در انتظار بازبینی',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
};

function senderName(message) {
  return (
    message?.user?.fullName ||
    message?.user?.name ||
    message?.user?.email ||
    message?.user?.phoneNumber ||
    message?.userId ||
    '—'
  );
}

export default function SafetyMessages() {
  const { showToast } = useToast();
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState(null);
  const [notes, setNotes] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await listSafetyMessages(status || undefined);
      setMessages(items);
    } catch (err) {
      const message = getErrorMessage(err, 'دریافت پیام‌های ایمنی ناموفق بود.');
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [status, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (message, action) => {
    if (pendingId) return;
    setPendingId(message.id);
    try {
      const note = notes[message.id]?.trim() || undefined;
      if (action === 'approve') {
        await approveSafetyMessage(message.id, note);
        showToast('پیام ایمنی تأیید شد.', 'success');
      } else {
        await rejectSafetyMessage(message.id, note);
        showToast('پیام ایمنی رد شد.', 'success');
      }
      setNotes((current) => ({ ...current, [message.id]: '' }));
      await load();
    } catch (err) {
      showToast(getErrorMessage(err, 'به‌روزرسانی وضعیت پیام ناموفق بود.'), 'error');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">بازبینی پیام‌های ایمنی</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            پیام‌های ارسالی کاربران را بررسی، تأیید یا رد کنید.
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
      ) : messages.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          پیام ایمنی یافت نشد.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">فرستنده</th>
                  <th className="px-4 py-3">محل</th>
                  <th className="px-4 py-3">متن پیام</th>
                  <th className="px-4 py-3">ویدیو</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تاریخ ثبت</th>
                  <th className="px-4 py-3">یادداشت بازبینی</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {messages.map((message) => (
                  <tr key={message.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-4">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{senderName(message)}</p>
                      {message.user?.email && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{message.user.email}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600 dark:text-slate-300">
                      {message.location || '—'}
                    </td>
                    <td className="max-w-md px-4 py-4">
                      <p className="whitespace-pre-wrap break-words leading-6 text-slate-700 dark:text-slate-200">
                        {message.text || '—'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs">
                      {message.videoUrl ? (
                        <a
                          href={message.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-violet-600 hover:underline dark:text-violet-300"
                        >
                          مشاهده ویدیو
                        </a>
                      ) : (
                        <span className="text-slate-400">ثبت نشده</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[message.status] ?? STATUS_STYLES.PENDING}`}>
                        {STATUS_LABELS[message.status] ?? message.status ?? '—'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatJalaliDate(message.createdAt)}
                    </td>
                    <td className="px-4 py-4">
                      {message.reviewNote && (
                        <p className="mb-2 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-300">
                          {message.reviewNote}
                        </p>
                      )}
                      <textarea
                        rows={2}
                        value={notes[message.id] ?? ''}
                        onChange={(event) => setNotes((current) => ({ ...current, [message.id]: event.target.value }))}
                        placeholder="یادداشت بازبینی (اختیاری)"
                        disabled={pendingId === message.id}
                        className="w-48 rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          className="text-xs"
                          loading={pendingId === message.id}
                          onClick={() => void review(message, 'approve')}
                        >
                          تأیید
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          className="text-xs"
                          loading={pendingId === message.id}
                          onClick={() => void review(message, 'reject')}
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
