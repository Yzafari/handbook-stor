import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/common/Modal.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import api, { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../../utils/format.js';

const STATUS_LABELS = {
  OPEN: 'باز',
  IN_PROGRESS: 'در حال بررسی',
  ANSWERED: 'پاسخ داده‌شده',
  RESOLVED: 'حل‌شده',
  CLOSED: 'بسته',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function Tickets() {
  const toast = useToast();
  const { hasRole } = useAuth();
  const canReply = hasRole('SUPER_ADMIN');

  const [tickets, setTickets] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState('ANSWERED');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');

  const load = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = { page: targetPage, limit: 10 };
      if (status) params.status = status;
      if (search.trim()) params.search = search.trim();
      const response = await api.get('/admin/support-tickets', { params });
      const payload = response?.data ?? {};
      setTickets(Array.isArray(payload.data) ? payload.data : []);
      setMeta({
        page: Number(payload.meta?.page) || targetPage,
        totalPages: Number(payload.meta?.totalPages) || 1,
      });
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت تیکت‌های پشتیبانی ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => {
    load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    load(1);
  };

  const openReply = (ticket) => {
    setSelected(ticket);
    setReplyText('');
    setReplyStatus(ticket.status === 'OPEN' || ticket.status === 'IN_PROGRESS' ? 'ANSWERED' : ticket.status || 'ANSWERED');
    setReplyError('');
  };

  const submitReply = async (event) => {
    event.preventDefault();
    if (!selected) return;
    if (!replyText.trim()) {
      setReplyError('متن پاسخ الزامی است.');
      return;
    }
    setSending(true);
    setReplyError('');
    try {
      await api.post(`/admin/support-tickets/${encodeURIComponent(selected.id)}/reply`, {
        reply: replyText.trim(),
        status: replyStatus,
      });
      toast.success('پاسخ تیکت ثبت شد.');
      setSelected(null);
      await load(page);
    } catch (err) {
      setReplyError(getErrorMessage(err, 'ثبت پاسخ ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-5 text-slate-800 dark:text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">تیکت‌های پشتیبانی</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            پاسخ به تیکت‌های کاربران فقط برای مدیر ارشد (SUPER_ADMIN) فعال است.
          </p>
        </div>
        <Button type="button" variant="outline" loading={loading} onClick={() => load(page)}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="min-w-48 flex-1">
          <span className="mb-1 block text-xs font-semibold text-slate-500">جستجو</span>
          <input className={inputClass} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="موضوع، متن یا ایمیل کاربر" />
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-slate-500">وضعیت</span>
          <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">همه وضعیت‌ها</option>
            {Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <Button type="submit" variant="outline">جستجو</Button>
      </form>

      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
          <button type="button" className="ms-3 font-bold underline" onClick={() => load(page)}>تلاش مجدد</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">کاربر</th>
              <th className="px-4 py-3 font-semibold">موضوع</th>
              <th className="px-4 py-3 font-semibold">وضعیت</th>
              <th className="px-4 py-3 font-semibold">تاریخ</th>
              <th className="px-4 py-3 font-semibold">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">در حال بارگذاری...</td></tr>
            ) : tickets.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">تیکتی یافت نشد.</td></tr>
            ) : (
              tickets.map((ticket) => (
                <tr key={ticket.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                    {ticket.user?.fullName || ticket.user?.name || ticket.user?.email || ticket.userId || '—'}
                  </td>
                  <td className="max-w-md px-4 py-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{ticket.subject || '—'}</p>
                    {ticket.message && <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{ticket.message}</p>}
                    {ticket.reply && (
                      <>
                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-emerald-700 dark:text-emerald-300">پاسخ: {ticket.reply}</p>
                        {(ticket.repliedAt || ticket.repliedBy) && (
                          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            پاسخ‌دهنده: {ticket.repliedBy?.fullName || ticket.repliedBy?.name || ticket.repliedBy?.email || 'نامشخص'}
                            {' · '}
                            {formatJalaliDate(ticket.repliedAt)}
                          </p>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {STATUS_LABELS[ticket.status] || ticket.status || '—'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{formatJalaliDate(ticket.createdAt)}</td>
                  <td className="px-4 py-3">
                    {canReply ? (
                      <Button type="button" variant="outline" className="text-xs" onClick={() => openReply(ticket)}>پاسخ</Button>
                    ) : (
                      <span className="text-xs text-slate-400">فقط SUPER_ADMIN</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(meta.totalPages || 1) > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>صفحه قبل</Button>
          <span className="text-xs text-slate-500">صفحه {toPersianDigits(page)} از {toPersianDigits(meta.totalPages)}</span>
          <Button type="button" variant="outline" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>صفحه بعد</Button>
        </div>
      )}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="پاسخ به تیکت">
        {selected && (
          <form onSubmit={submitReply} className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <p className="font-bold text-slate-800 dark:text-slate-100">{selected.subject}</p>
              {selected.message && <p className="mt-1 whitespace-pre-wrap text-xs leading-6 text-slate-600 dark:text-slate-300">{selected.message}</p>}
              {selected.reply && (
                <div className="mt-2 border-t border-slate-200 pt-2 text-xs text-emerald-700 dark:border-slate-700 dark:text-emerald-300">
                  <p className="whitespace-pre-wrap">پاسخ قبلی: {selected.reply}</p>
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    پاسخ‌دهنده: {selected.repliedBy?.fullName || selected.repliedBy?.name || selected.repliedBy?.email || 'نامشخص'}
                    {' · '}
                    {formatJalaliDate(selected.repliedAt)}
                  </p>
                </div>
              )}
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">متن پاسخ</span>
              <textarea rows={4} maxLength={5000} className={inputClass} value={replyText} onChange={(e) => setReplyText(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">وضعیت پس از پاسخ</span>
              <select className={inputClass} value={replyStatus} onChange={(e) => setReplyStatus(e.target.value)}>
                {Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            {replyError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{replyError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSelected(null)}>انصراف</Button>
              <Button type="submit" loading={sending}>ثبت پاسخ</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
