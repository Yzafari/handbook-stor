import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Lock, MessageSquare, RefreshCw, Send } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { StatusPill, TicketConversation, TicketEditor } from '../../components/tickets/TicketParts.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import api, { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate } from '../../utils/format.js';
import { normalizeTicket, saveClosedTicket } from '../../utils/ticket.js';

const STATUS_LABELS = {
  OPEN: 'باز / در حال بررسی',
  IN_PROGRESS: 'در حال بررسی',
  ANSWERED: 'پاسخ داده‌شده',
  CLOSED: 'بسته شده',
};

const inputClass = 'ticket-input';

export default function Tickets() {
  const toast = useToast();
  const { hasAnyRole } = useAuth();
  // Both ADMIN and SUPER_ADMIN can read, reply and close tickets.
  const canManage = hasAnyRole('ADMIN', 'SUPER_ADMIN');

  const [tickets, setTickets] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyAttachment, setReplyAttachment] = useState(null);
  const [replyStatus, setReplyStatus] = useState('ANSWERED');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [closing, setClosing] = useState(false);
  const [replyError, setReplyError] = useState('');

  // TODO(api): GET /admin/support-tickets/unread-count — admin/super-admin unread counter.
  const loadUnread = useCallback(async () => {
    try {
      const res = await api.get('/admin/support-tickets/unread-count');
      const unread = Number(res?.data?.data?.unread) || 0;
      setUnreadCount(unread);
      // Keep the sidebar badge in sync right after a ticket is opened.
      window.dispatchEvent(new CustomEvent('ticket-unread-changed', { detail: unread }));
    } catch { /* badge is best effort */ }
  }, []);

  // TODO(api): GET /admin/support-tickets — list every ticket with unread state.
  const load = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = { page: targetPage, limit: 10 };
      if (status) params.status = status;
      if (search.trim()) params.search = search.trim();
      const response = await api.get('/admin/support-tickets', { params });
      const payload = response?.data ?? {};
      const list = (Array.isArray(payload.data) ? payload.data : []).map(normalizeTicket).filter(Boolean);
      setTickets(list);
      setMeta({
        page: Number(payload.meta?.page) || targetPage,
        totalPages: Number(payload.meta?.totalPages) || 1,
      });
      loadUnread();
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت تیکت‌های پشتیبانی ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [page, status, search, loadUnread]);

  useEffect(() => {
    load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status]);

  useEffect(() => { loadUnread(); }, [loadUnread]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    load(1);
  };

  // TODO(api): GET /admin/support-tickets/:id — opening a ticket marks it read.
  const openTicket = async (ticket) => {
    setSelected(ticket);
    setReplyText('');
    setReplyAttachment(null);
    setReplyError('');
    setReplyStatus(ticket.status === 'answered' ? 'ANSWERED' : 'ANSWERED');
    setDetailLoading(true);
    try {
      const res = await api.get(`/admin/support-tickets/${encodeURIComponent(ticket.id)}`);
      const fresh = normalizeTicket(res?.data?.data ?? res?.data);
      if (fresh) {
        setSelected(fresh);
        setTickets((current) => current.map((item) => (
          item.id === fresh.id ? { ...item, unreadCount: 0, messages: fresh.messages } : item
        )));
        if (fresh.status === 'closed') saveClosedTicket(fresh);
      }
      loadUnread();
    } catch (err) {
      toast.error(getErrorMessage(err, 'دریافت جزئیات تیکت ناموفق بود.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const uploadFile = async (file) => {
    const form = new FormData();
    form.append('file', file);
    // TODO(api): POST /tickets/upload — upload the attachment and return its URL.
    const res = await api.post('/tickets/upload', form);
    const data = res?.data?.data ?? res?.data;
    if (!data?.url) throw new Error('آپلود فایل ناموفق بود.');
    return { url: data.url, name: data.name || file.name };
  };

  const handleFile = async (file) => {
    setUploading(true);
    setReplyError('');
    try {
      setReplyAttachment(await uploadFile(file));
    } catch (err) {
      setReplyError(getErrorMessage(err, 'آپلود فایل ناموفق بود.'));
    } finally {
      setUploading(false);
    }
  };

  // TODO(api): POST /admin/support-tickets/:id/reply — send the admin/super-admin reply.
  const submitReply = async (event) => {
    event.preventDefault();
    if (!selected || selected.status === 'closed') return;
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
        attachmentUrl: replyAttachment?.url || '',
        attachmentName: replyAttachment?.name || '',
      });
      toast.success('پاسخ تیکت ثبت شد.');
      setReplyText('');
      setReplyAttachment(null);
      const detail = await api.get(`/admin/support-tickets/${encodeURIComponent(selected.id)}`);
      const fresh = normalizeTicket(detail?.data?.data ?? detail?.data);
      if (fresh) {
        setSelected(fresh);
        if (fresh.status === 'closed') saveClosedTicket(fresh);
      }
      await load(page);
      loadUnread();
    } catch (err) {
      setReplyError(getErrorMessage(err, 'ثبت پاسخ ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  // TODO(api): POST /admin/support-tickets/:id/close — admin/super-admin closes the ticket.
  const closeTicket = async () => {
    if (!selected || selected.status === 'closed') return;
    setClosing(true);
    try {
      await api.post(`/admin/support-tickets/${encodeURIComponent(selected.id)}/close`);
      let closed = { ...selected, status: 'closed', closedAt: new Date().toISOString() };
      try {
        const detail = await api.get(`/admin/support-tickets/${encodeURIComponent(selected.id)}`);
        const fresh = normalizeTicket(detail?.data?.data ?? detail?.data);
        if (fresh) closed = { ...fresh, status: 'closed', closedAt: fresh.closedAt || closed.closedAt };
      } catch { /* local close is enough */ }
      setSelected(closed);
      saveClosedTicket(closed);
      toast.success('تیکت بسته شد.');
      await load(page);
      loadUnread();
    } catch (err) {
      toast.error(getErrorMessage(err, 'بستن تیکت ناموفق بود.'));
    } finally {
      setClosing(false);
    }
  };

  if (selected) {
    const isClosed = selected.status === 'closed';
    return (
      <div dir="rtl" className="ticket-page -m-4 min-h-screen p-4 sm:-m-6 sm:p-6 lg:-m-8 lg:p-8">
        <div className="mx-auto max-w-4xl space-y-5">
          <header className="ticket-card space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <button type="button" className="ticket-btn-outline !px-2.5 !py-2" onClick={() => setSelected(null)} aria-label="بازگشت">
                  <ArrowRight className="size-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-xl font-black" style={{ color: 'var(--text)' }}>{selected.subject || 'بدون موضوع'}</h1>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <span>شناسه تیکت: {selected.trackingCode || selected.id}</span>
                    <StatusPill status={selected.status} />
                    {selected.user?.fullName || selected.user?.name
                      ? <span>کاربر: {selected.user.fullName || selected.user.name}</span>
                      : selected.guestIdentifier
                        ? <span>مهمان: <span dir="ltr">{selected.guestIdentifier}</span></span>
                        : null}
                  </p>
                </div>
              </div>
              {canManage && (
                <button type="button" className="ticket-btn-danger" disabled={isClosed || closing} onClick={closeTicket}>
                  <Lock className="size-4" />
                  {isClosed ? 'تیکت بسته شده' : closing ? 'در حال بستن...' : 'بستن تیکت'}
                </button>
              )}
            </div>
            {isClosed && selected.closedAt && (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                زمان بسته شدن: {formatJalaliDate(selected.closedAt, { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </header>

          <section className="ticket-card space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="size-4" style={{ color: 'var(--text-muted)' }} />
              <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>گفتگوها</h2>
              {detailLoading && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>در حال بروزرسانی...</span>}
            </div>
            <TicketConversation messages={selected.messages} />
          </section>

          <section className="ticket-card space-y-4">
            <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>ارسال پاسخ</h2>
            {isClosed ? (
              <div className="ticket-alert-danger" role="status">
                این تیکت بسته شده است و امکان ارسال پاسخ جدید وجود ندارد
              </div>
            ) : (
              <form onSubmit={submitReply} className="space-y-3">
                <TicketEditor
                  value={replyText}
                  onChange={setReplyText}
                  disabled={!canManage || sending || uploading}
                  onPickFile={handleFile}
                  attachment={replyAttachment}
                  onRemoveAttachment={() => setReplyAttachment(null)}
                  uploading={uploading}
                />
                <label className="block">
                  <span className="mb-1 block text-sm font-bold" style={{ color: 'var(--text)' }}>وضعیت پس از پاسخ</span>
                  <select className={inputClass} value={replyStatus} onChange={(event) => setReplyStatus(event.target.value)}>
                    <option value="ANSWERED">پاسخ داده شده</option>
                    <option value="IN_PROGRESS">در حال بررسی</option>
                    <option value="OPEN">باز</option>
                  </select>
                </label>
                {replyError && <p className="ticket-alert-danger" role="alert">{replyError}</p>}
                <button type="submit" className="ticket-btn-primary" disabled={!canManage || sending || uploading}>
                  <Send className="size-4" />
                  {sending ? 'در حال ارسال...' : 'ارسال پاسخ'}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="space-y-5 text-slate-800 dark:text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            تیکت‌های پشتیبانی
            {unreadCount > 0 && (
              <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-red-600 px-2 text-xs font-bold leading-6 text-white">
                {unreadCount}
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            پاسخ‌دهی و بستن تیکت‌ها برای ادمین و سوپرادمین فعال است.
          </p>
        </div>
        <Button type="button" variant="outline" loading={loading} onClick={() => load(page)}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      <form onSubmit={handleSearch} className="ticket-card flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1">
          <span className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>جستجو</span>
          <input className={inputClass} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="موضوع، متن، کد پیگیری یا کاربر" />
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>وضعیت</span>
          <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">همه وضعیت‌ها</option>
            {Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button type="submit" className="ticket-btn-outline">جستجو</button>
      </form>

      {error && (
        <div role="alert" className="ticket-alert-danger">
          {error}
          <button type="button" className="ms-3 font-bold underline" onClick={() => load(page)}>تلاش مجدد</button>
        </div>
      )}

      <div className="ticket-card !p-0 overflow-x-auto">
        <table className="min-w-full text-right text-sm">
          <thead style={{ background: 'var(--surface-2)', color: 'var(--text-muted)' }}>
            <tr>
              <th className="px-4 py-3 font-semibold">کاربر</th>
              <th className="px-4 py-3 font-semibold">موضوع</th>
              <th className="px-4 py-3 font-semibold">وضعیت</th>
              <th className="px-4 py-3 font-semibold">تاریخ</th>
              <th className="px-4 py-3 font-semibold">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>در حال بارگذاری...</td></tr>
            ) : tickets.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>تیکتی یافت نشد.</td></tr>
            ) : (
              tickets.map((ticket) => {
                const unread = ticket.unreadCount > 0;
                return (
                  <tr
                    key={ticket.id}
                    style={{
                      background: unread ? 'var(--row-unread-bg)' : 'transparent',
                      borderTop: '1px solid var(--border)',
                      color: 'var(--text)',
                    }}
                  >
                    <td className="px-4 py-3">
                      {ticket.user?.fullName || ticket.user?.name || ticket.user?.email || ticket.user?.phoneNumber
                        || (ticket.guestIdentifier ? `مهمان: ${ticket.guestIdentifier}` : '—')}
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <p className="flex items-center gap-2 font-semibold">
                        {unread && <span className="inline-block size-2.5 shrink-0 rounded-full bg-red-600" aria-label="خوانده‌نشده" />}
                        {ticket.subject || '—'}
                        {unread && (
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-bold leading-5 text-white">
                            {ticket.unreadCount}
                          </span>
                        )}
                      </p>
                      {ticket.lastMessageSummary && (
                        <p className="mt-1 line-clamp-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>{ticket.lastMessageSummary}</p>
                      )}
                    </td>
                    <td className="px-4 py-3"><StatusPill status={ticket.status} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {formatJalaliDate(ticket.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" className="ticket-btn-outline !px-3 !py-1.5 text-xs" onClick={() => openTicket(ticket)}>
                        {canManage ? 'مشاهده / پاسخ' : 'مشاهده'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {(meta.totalPages || 1) > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button type="button" className="ticket-btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>صفحه قبل</button>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>صفحه {meta.page} از {meta.totalPages}</span>
          <button type="button" className="ticket-btn-outline" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>صفحه بعد</button>
        </div>
      )}
    </div>
  );
}
