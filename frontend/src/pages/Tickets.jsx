import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Inbox, Lock, MessageSquare, Plus, Send } from 'lucide-react';

import api, { getErrorMessage } from '../utils/api.js';
import { useToast } from '../hooks/useToast.js';
import { StatusPill, TicketConversation, TicketEditor } from '../components/tickets/TicketParts.jsx';
import {
  CLOSED_TICKETS_KEY,
  loadClosedTickets,
  mergeClosedTickets,
  normalizeTicket,
  saveClosedTicket,
} from '../utils/ticket.js';
import { formatJalaliDate } from '../utils/format.js';

const SUPPORT_RULES = [
  'حداکثر تا ۲۴ ساعت پس از ارسال تیکت پاسخ داده می‌شود.',
  'تیکت‌های نیازمند بررسی بیشتر زمان پاسخ‌دهی طولانی‌تری دارند.',
  'تمام تیکت‌ها توسط کارشناسان بررسی می‌شوند و نیاز به تماس تلفنی نیست.',
  'در صورت عدم پاسخ کاربر تا ۷۲ ساعت، تیکت به‌صورت خودکار بسته می‌شود.',
];

function ClosedTicketsSection({ tickets, onOpen }) {
  if (!tickets.length) return null;
  return (
    <section className="ticket-card space-y-3" aria-label="تیکت‌های بسته">
      <div className="flex items-center gap-2">
        <Lock className="size-4" style={{ color: 'var(--text-muted)' }} />
        <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>تیکت‌های بسته</h2>
      </div>
      <ul className="space-y-2">
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <button
              type="button"
              onClick={() => onOpen(ticket)}
              className="w-full rounded-xl border p-3 text-right transition hover:opacity-90"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold">{ticket.subject || 'بدون موضوع'}</span>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  شناسه: {ticket.trackingCode || ticket.id}
                </span>
              </div>
              <p className="mt-1 line-clamp-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                {ticket.lastMessageSummary || 'بدون پیام'}
              </p>
              <p className="mt-1 text-[11px]" style={{ color: 'var(--text-subtle)' }}>
                تاریخ بستن: {ticket.closedAt ? formatJalaliDate(ticket.closedAt, { hour: '2-digit', minute: '2-digit' }) : '—'}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Tickets() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState([]);
  const [closedTickets, setClosedTickets] = useState(() => loadClosedTickets());
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  // New ticket form
  const [subject, setSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newAttachment, setNewAttachment] = useState(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  // Reply form
  const [replyText, setReplyText] = useState('');
  const [replyAttachment, setReplyAttachment] = useState(null);
  const [sending, setSending] = useState(false);
  const [replying, setReplying] = useState(false);
  const [closing, setClosing] = useState(false);
  const [replyError, setReplyError] = useState('');

  // TODO(api): GET /tickets/my — replace with the final tickets API contract.
  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/tickets/my');
      const list = (res.data?.data ?? res.data ?? []).map(normalizeTicket).filter(Boolean);
      setTickets(list);
      setClosedTickets(mergeClosedTickets(list));
      const unreadTickets = list.filter((ticket) => ticket.unreadCount > 0).length;
      window.dispatchEvent(new CustomEvent('ticket-unread-changed', { detail: unreadTickets }));
    } catch (err) {
      toast.error(getErrorMessage(err, 'دریافت تیکت‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { loadTickets(); }, [loadTickets]);

  // TODO(api): GET /tickets/id/:id — fetch the ticket detail and mark replies read.
  const openTicket = useCallback(async (ticket) => {
    if (!ticket?.id) return;
    setSelected(ticket);
    setReplyText('');
    setReplyAttachment(null);
    setReplyError('');
    setSearchParams({ ticket: ticket.id }, { replace: true });
    if (ticket.status === 'closed') return;
    setDetailLoading(true);
    try {
      const res = await api.get(`/tickets/id/${encodeURIComponent(ticket.id)}`);
      const fresh = normalizeTicket(res.data?.data ?? res.data);
      if (fresh) {
        setSelected(fresh);
        setTickets((current) => {
          const next = current.map((item) => (item.id === fresh.id ? fresh : item));
          window.dispatchEvent(new CustomEvent('ticket-unread-changed', { detail: next.filter((item) => item.unreadCount > 0).length }));
          return next;
        });
      }
    } catch {
      // Keep the already loaded ticket when the detail fetch fails.
    } finally {
      setDetailLoading(false);
    }
  }, [setSearchParams]);

  // Open a ticket from the ?ticket= query string (notification links).
  useEffect(() => {
    const ticketId = searchParams.get('ticket');
    if (!ticketId || selected?.id === ticketId) return;
    const found = tickets.find((item) => item.id === ticketId) || closedTickets.find((item) => item.id === ticketId);
    if (found) openTicket(found);
  }, [searchParams, tickets, closedTickets, selected?.id, openTicket]);

  const uploadFile = async (file) => {
    const form = new FormData();
    form.append('file', file);
    // TODO(api): POST /tickets/upload — upload the attachment and return its URL.
    const res = await api.post('/tickets/upload', form);
    const data = res.data?.data ?? res.data;
    if (!data?.url) throw new Error('آپلود فایل ناموفق بود.');
    return { url: data.url, name: data.name || file.name };
  };

  const handleNewFile = async (file) => {
    try {
      setFormError('');
      const uploaded = await uploadFile(file);
      setNewAttachment(uploaded);
    } catch (err) {
      setFormError(getErrorMessage(err, 'آپلود فایل ناموفق بود.'));
    }
  };

  const handleReplyFile = async (file) => {
    try {
      setReplyError('');
      setReplying(true);
      const uploaded = await uploadFile(file);
      setReplyAttachment(uploaded);
    } catch (err) {
      setReplyError(getErrorMessage(err, 'آپلود فایل ناموفق بود.'));
    } finally {
      setReplying(false);
    }
  };

  // TODO(api): POST /tickets — connect to the final create-ticket endpoint.
  const createTicket = async (event) => {
    event.preventDefault();
    if (!subject.trim() || !newMessage.trim()) {
      setFormError('موضوع و متن تیکت الزامی است.');
      return;
    }
    setCreating(true);
    setFormError('');
    try {
      const res = await api.post('/tickets', {
        subject: subject.trim(),
        message: newMessage.trim(),
        category: 'Other',
        attachmentUrl: newAttachment?.url || '',
        attachmentName: newAttachment?.name || '',
      });
      const data = res.data?.data ?? res.data;
      const newId = data?.ticket_id || data?.id;
      setSubject('');
      setNewMessage('');
      setNewAttachment(null);
      toast.success('تیکت با موفقیت ثبت شد.');
      await loadTickets();
      if (newId) {
        // TODO(api): GET /tickets/id/:id — reload the created ticket.
        try {
          const detail = await api.get(`/tickets/id/${encodeURIComponent(newId)}`);
          const fresh = normalizeTicket(detail.data?.data ?? detail.data);
          if (fresh) openTicket(fresh);
        } catch { /* list reload above is enough */ }
      }
    } catch (err) {
      setFormError(getErrorMessage(err, 'ثبت تیکت ناموفق بود.'));
    } finally {
      setCreating(false);
    }
  };

  // TODO(api): POST /tickets/:id/messages — connect to the final reply endpoint.
  const submitReply = async (event) => {
    event.preventDefault();
    if (!selected?.id || selected.status === 'closed') return;
    if (!replyText.trim()) {
      setReplyError('متن پاسخ الزامی است.');
      return;
    }
    setSending(true);
    setReplyError('');
    try {
      await api.post(`/tickets/${encodeURIComponent(selected.id)}/messages`, {
        message: replyText.trim(),
        attachmentUrl: replyAttachment?.url || '',
        attachmentName: replyAttachment?.name || '',
      });
      setReplyText('');
      setReplyAttachment(null);
      toast.success('پاسخ شما ثبت شد.');
      // TODO(api): refresh ticket + list after reply.
      const detail = await api.get(`/tickets/id/${encodeURIComponent(selected.id)}`);
      const fresh = normalizeTicket(detail.data?.data ?? detail.data);
      if (fresh) setSelected(fresh);
      await loadTickets();
    } catch (err) {
      setReplyError(getErrorMessage(err, 'ثبت پاسخ ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  // TODO(api): POST /tickets/:id/close — connect to the final close-ticket endpoint.
  const closeTicket = async () => {
    if (!selected?.id || selected.status === 'closed') return;
    setClosing(true);
    try {
      await api.post(`/tickets/${encodeURIComponent(selected.id)}/close`);
      const closed = {
        ...selected,
        status: 'closed',
        closedAt: selected.closedAt || new Date().toISOString(),
        closedAtServer: new Date().toISOString(),
      };
      // Prefer the server ticket shape when available.
      let finalTicket = closed;
      try {
        // TODO(api): GET /tickets/id/:id — read the closed ticket with closedAt.
        const detail = await api.get(`/tickets/id/${encodeURIComponent(selected.id)}`);
        const fresh = normalizeTicket(detail.data?.data ?? detail.data);
        if (fresh) finalTicket = { ...fresh, status: 'closed', closedAt: fresh.closedAt || closed.closedAt };
      } catch { /* local close is enough */ }
      setSelected(finalTicket);
      setClosedTickets(saveClosedTicket(finalTicket));
      toast.success('تیکت بسته شد.');
      await loadTickets();
    } catch (err) {
      toast.error(getErrorMessage(err, 'بستن تیکت ناموفق بود.'));
    } finally {
      setClosing(false);
    }
  };

  const sortedClosed = useMemo(
    () => [...closedTickets].sort((a, b) => new Date(b.closedAt || 0) - new Date(a.closedAt || 0)),
    [closedTickets],
  );
  // Closed tickets are listed in their own section at the bottom.
  const activeTickets = useMemo(() => tickets.filter((ticket) => ticket.status !== 'closed'), [tickets]);

  const backToList = () => {
    setSelected(null);
    setSearchParams({}, { replace: true });
  };

  return (
    <div dir="rtl" className="ticket-page min-h-screen">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        {selected ? (
          <>
            {/* Ticket detail header */}
            <header className="ticket-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  <button type="button" onClick={backToList} className="ticket-btn-outline !px-2.5 !py-2" aria-label="بازگشت">
                    <ArrowRight className="size-4" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="truncate text-xl font-black" style={{ color: 'var(--text)' }}>{selected.subject || 'بدون موضوع'}</h1>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span>شناسه تیکت: {selected.trackingCode || selected.id}</span>
                      <StatusPill status={selected.status} />
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeTicket}
                  disabled={selected.status === 'closed' || closing}
                  className="ticket-btn-danger"
                >
                  <Lock className="size-4" />
                  {selected.status === 'closed' ? 'تیکت بسته شده' : closing ? 'در حال بستن...' : 'بستن تیکت'}
                </button>
              </div>
              {selected.status === 'closed' && selected.closedAt && (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  زمان بسته شدن: {formatJalaliDate(selected.closedAt, { hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
            </header>

            {/* Conversation */}
            <section className="ticket-card space-y-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4" style={{ color: 'var(--text-muted)' }} />
                <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>گفتگوها</h2>
                {detailLoading && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>در حال بروزرسانی...</span>}
              </div>
              <TicketConversation messages={selected.messages} />
            </section>

            {/* Reply card */}
            <section className="ticket-card space-y-4">
              <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>ارسال پاسخ</h2>
              {selected.status === 'closed' ? (
                <div className="ticket-alert-danger" role="status">
                  این تیکت بسته شده است و امکان ارسال پاسخ جدید وجود ندارد
                </div>
              ) : (
                <>
                  <ul className="ticket-rules list-disc pr-5">
                    {SUPPORT_RULES.map((rule) => <li key={rule}>{rule}</li>)}
                  </ul>
                  <form onSubmit={submitReply} className="space-y-3">
                    <TicketEditor
                      value={replyText}
                      onChange={setReplyText}
                      disabled={sending || replying}
                      onPickFile={handleReplyFile}
                      attachment={replyAttachment}
                      onRemoveAttachment={() => setReplyAttachment(null)}
                      uploading={replying}
                    />
                    {replyError && <p className="ticket-alert-danger" role="alert">{replyError}</p>}
                    <button type="submit" className="ticket-btn-primary" disabled={sending || replying}>
                      <Send className="size-4" />
                      {sending ? 'در حال ارسال...' : 'ارسال تیکت'}
                    </button>
                  </form>
                </>
              )}
            </section>
          </>
        ) : (
          <>
            {/* New ticket */}
            <section className="ticket-card space-y-4">
              <div className="flex items-center gap-2">
                <Plus className="size-5" style={{ color: 'var(--primary)' }} />
                <h1 className="text-xl font-black" style={{ color: 'var(--text)' }}>تیکت به ادمین / پشتیبانی</h1>
              </div>
              <form onSubmit={createTicket} className="space-y-3">
                <input
                  className="ticket-input"
                  placeholder="موضوع تیکت"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  aria-label="موضوع تیکت"
                />
                <TicketEditor
                  value={newMessage}
                  onChange={setNewMessage}
                  disabled={creating}
                  onPickFile={handleNewFile}
                  attachment={newAttachment}
                  onRemoveAttachment={() => setNewAttachment(null)}
                  uploading={false}
                />
                {formError && <p className="ticket-alert-danger" role="alert">{formError}</p>}
                <button type="submit" className="ticket-btn-primary" disabled={creating}>
                  <Send className="size-4" />
                  {creating ? 'در حال ارسال...' : 'ارسال تیکت'}
                </button>
              </form>
            </section>

            {/* My tickets */}
            <section className="ticket-card space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="size-4" style={{ color: 'var(--text-muted)' }} />
                <h2 className="text-base font-extrabold" style={{ color: 'var(--text)' }}>تیکت‌های من</h2>
              </div>
              {loading ? (
                <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>در حال بارگذاری...</p>
              ) : activeTickets.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  <Inbox className="size-6" />
                  <p className="text-sm">تیکت فعالی ندارید.</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {activeTickets.map((ticket) => (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => openTicket(ticket)}
                        className="w-full rounded-xl border p-3 text-right transition hover:opacity-90"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold">{ticket.subject}</span>
                          <span className="flex items-center gap-2">
                            {ticket.unreadCount > 0 && (
                              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-5 text-white">
                                {ticket.unreadCount}
                              </span>
                            )}
                            <StatusPill status={ticket.status} />
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {ticket.lastMessageSummary || 'بدون پیام'}
                        </p>
                        <p className="mt-1 text-[11px]" style={{ color: 'var(--text-subtle)' }}>
                          شناسه: {ticket.trackingCode || ticket.id} · {formatJalaliDate(ticket.createdAt)}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {/* Closed tickets always shown at the bottom of the page */}
        <ClosedTicketsSection tickets={sortedClosed} onOpen={openTicket} />
        <p className="text-center text-[11px]" style={{ color: 'var(--text-subtle)' }} data-storage-key={CLOSED_TICKETS_KEY}>
          تیکت‌های بسته در حافظه دستگاه ذخیره می‌شوند.
        </p>
      </div>
    </div>
  );
}
