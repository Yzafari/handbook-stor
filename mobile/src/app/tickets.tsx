import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Lock, MessageSquare, Paperclip, Plus, Send } from 'lucide-react-native';
import { api, getApiBaseUrl } from '../core/network/api';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi, type Ui } from '../core/theme/gridhandUi';

const CLOSED_TICKETS_KEY = 'closed_tickets_v1';

const STATUS_LABELS: Record<string, string> = {
  open: 'در حال بررسی',
  in_progress: 'در حال بررسی',
  answered: 'پاسخ داده شده',
  closed: 'بسته شده',
};

const SENDER_ROLE_LABELS: Record<string, string> = {
  user: 'کاربر',
  admin: 'پشتیبان',
  super_admin: 'مدیر ارشد',
};

const SUPPORT_RULES = [
  'حداکثر تا ۲۴ ساعت پس از ارسال تیکت پاسخ داده می‌شود.',
  'تیکت‌های نیازمند بررسی بیشتر زمان پاسخ‌دهی طولانی‌تری دارند.',
  'تمام تیکت‌ها توسط کارشناسان بررسی می‌شوند و نیاز به تماس تلفنی نیست.',
  'در صورت عدم پاسخ کاربر تا ۷۲ ساعت، تیکت به‌صورت خودکار بسته می‌شود.',
];

type Attachment = { url: string; name: string };

type TicketMessage = {
  id: string;
  senderName: string;
  senderRole: 'user' | 'admin' | 'super_admin';
  text: string;
  attachmentUrl: string;
  attachmentName: string;
  createdAt: string | null;
  dateDivider: string;
};

type TicketData = {
  id: string;
  trackingCode: string;
  subject: string;
  status: 'open' | 'in_progress' | 'answered' | 'closed';
  closedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  unreadCount: number;
  lastMessageSummary: string;
  messages: TicketMessage[];
};

function normalizeStatus(value: unknown): TicketData['status'] {
  const status = String(value || 'OPEN').toUpperCase();
  if (status === 'CLOSED' || status === 'RESOLVED') return 'closed';
  if (status === 'ANSWERED') return 'answered';
  if (status === 'IN_PROGRESS' || status === 'PENDING') return 'in_progress';
  return 'open';
}

function senderRoleOf(value: unknown): TicketMessage['senderRole'] {
  const role = String(value || 'user').toLowerCase();
  if (role === 'admin' || role === 'support') return 'admin';
  if (role.includes('super')) return 'super_admin';
  return 'user';
}

function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(date);
  } catch {
    return '—';
  }
}

function normalizeTicket(raw: any): TicketData | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawMessages: any[] = Array.isArray(raw.messages) && raw.messages.length
    ? raw.messages
    : (raw.message ? [{ senderName: raw.user?.name || raw.user?.fullName || 'کاربر', senderRole: 'user', text: raw.message, createdAt: raw.createdAt }] : []);
  const messages: TicketMessage[] = rawMessages.map((message, index) => {
    const senderRole = senderRoleOf(message.senderRole || message.senderType);
    const createdAt = message.createdAt || raw.createdAt || null;
    return {
      id: message.id || `${raw.id}-m-${index}`,
      senderName: message.senderName || (senderRole === 'user'
        ? (raw.user?.name || raw.user?.fullName || 'کاربر')
        : senderRole === 'super_admin' ? 'مدیر ارشد' : 'پشتیبان'),
      senderRole,
      text: message.text || message.message || '',
      attachmentUrl: message.attachmentUrl || message.attachments?.url || '',
      attachmentName: message.attachmentName || message.attachments?.name || '',
      createdAt,
      dateDivider: formatDate(createdAt),
    };
  });
  const status = normalizeStatus(raw.status);
  const last = messages[messages.length - 1];
  return {
    id: String(raw.id || ''),
    trackingCode: String(raw.trackingCode || raw.tracking_code || ''),
    subject: String(raw.subject || ''),
    status,
    closedAt: raw.closedAt || raw.closed_at || (status === 'closed' ? raw.updatedAt || null : null),
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
    unreadCount: Number(raw.unreadCount) || 0,
    lastMessageSummary: raw.lastMessageSummary || last?.text?.slice(0, 140) || '',
    messages,
  };
}

async function loadClosedTickets(): Promise<TicketData[]> {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(CLOSED_TICKETS_KEY)) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeTicket).filter(Boolean) as TicketData[];
  } catch {
    return [];
  }
}

function completeness(ticket: TicketData) {
  return ticket.messages.length + (ticket.closedAt ? 1 : 0) + (ticket.subject ? 1 : 0);
}

async function saveClosedTicket(rawTicket: TicketData): Promise<TicketData[]> {
  const ticket = normalizeTicket(rawTicket);
  if (!ticket || !ticket.id) return loadClosedTickets();
  const list = await loadClosedTickets();
  const index = list.findIndex((item) => item.id === ticket.id);
  const stored: TicketData = {
    ...ticket,
    status: 'closed',
    closedAt: ticket.closedAt || new Date().toISOString(),
  };
  if (index === -1) {
    list.unshift(stored);
  } else {
    const existing = list[index];
    list[index] = completeness(stored) >= completeness(existing)
      ? { ...existing, ...stored, messages: stored.messages.length ? stored.messages : existing.messages }
      : { ...stored, ...existing, closedAt: existing.closedAt || stored.closedAt };
  }
  try {
    await AsyncStorage.setItem(CLOSED_TICKETS_KEY, JSON.stringify(list));
  } catch { /* storage may be unavailable */ }
  return list;
}

function applyFormat(text: string, selection: { start: number; end: number }, format: 'bold' | 'italic' | 'code' | 'list') {
  const selected = text.slice(selection.start, selection.end) || 'متن';
  let wrapped = selected;
  if (format === 'bold') wrapped = `**${selected}**`;
  else if (format === 'italic') wrapped = `*${selected}*`;
  else if (format === 'code') wrapped = `\`${selected}\``;
  else if (format === 'list') wrapped = `- ${selected.split('\n').join('\n- ')}`;
  const next = `${text.slice(0, selection.start)}${wrapped}${text.slice(selection.end)}`;
  return { text: next, caret: selection.start + wrapped.length };
}

const PERSIAN_RE = /[\u0600-\u06FF]/;

/** Show the server message only when it is Persian; never expose raw English errors. */
function friendlyError(error: any, fallback: string) {
  const raw = error?.response?.data?.error?.message || error?.response?.data?.message || '';
  return typeof raw === 'string' && PERSIAN_RE.test(raw) ? raw : fallback;
}

function absoluteUrl(url: string) {
  if (/^https?:\/\//i.test(url)) return url;
  try {
    const origin = getApiBaseUrl().replace(/\/api\/v\d+\/?$/i, '');
    return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
  } catch {
    return url;
  }
}

type Styles = ReturnType<typeof createStyles>;

function MessageList({ messages, s }: { messages: TicketMessage[]; s: Styles }) {
  if (!messages.length) {
    return (
      <View style={s.emptyBox}>
        <Text style={s.emptyText}>هنوز پیامی برای این تیکت ثبت نشده است</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      {messages.map((message, index) => {
        const showDivider = index === 0 || message.dateDivider !== messages[index - 1]?.dateDivider;
        const isAdmin = message.senderRole !== 'user';
        return (
          <View key={message.id} style={{ gap: 6 }}>
            {showDivider && (
              <View style={s.dividerRow}>
                <View style={s.dividerLine} />
                <Text style={s.dividerText}>{message.dateDivider}</Text>
                <View style={s.dividerLine} />
              </View>
            )}
            <View style={isAdmin ? s.bubbleAdmin : s.bubbleUser}>
              <View style={s.bubbleHead}>
                <Text style={s.bubbleSender}>
                  {message.senderName} ({SENDER_ROLE_LABELS[message.senderRole] || 'کاربر'})
                </Text>
                <Text style={s.bubbleTime}>{formatDate(message.createdAt, true)}</Text>
              </View>
              <Text style={isAdmin ? s.bubbleTextAdmin : s.bubbleTextUser}>{message.text}</Text>
              {!!message.attachmentUrl && (
                <Pressable onPress={() => void Linking.openURL(absoluteUrl(message.attachmentUrl))} style={s.attachmentLink}>
                  <Paperclip size={13} color={s.link.color} />
                  <Text style={s.link} numberOfLines={1}>
                    دانلود فایل پیوست{message.attachmentName ? `: ${message.attachmentName}` : ''}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function TicketsScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const s = useMemo(() => createStyles(ui, isDark, textAlign, rowDirection), [ui, isDark, textAlign, rowDirection]);
  // Placeholder color keeps at least 4.5:1 contrast on the input background in both themes.
  const placeholderColor = isDark ? '#A8B8CC' : '#3F556B';

  const [tickets, setTickets] = useState<TicketData[]>([]);
  const [closedTickets, setClosedTickets] = useState<TicketData[]>([]);
  const [selected, setSelected] = useState<TicketData | null>(null);
  const [loading, setLoading] = useState(true);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [newAttachment, setNewAttachment] = useState<Attachment | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  const [replyText, setReplyText] = useState('');
  const [replyAttachment, setReplyAttachment] = useState<Attachment | null>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [newSelection, setNewSelection] = useState({ start: 0, end: 0 });
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [closing, setClosing] = useState(false);
  const [replyError, setReplyError] = useState('');
  const replyInputRef = useRef<any>(null);
  const newMessageInputRef = useRef<any>(null);

  // Closed tickets are listed in their own section at the bottom (same as web).
  const activeTickets = useMemo(() => tickets.filter((ticket) => ticket.status !== 'closed'), [tickets]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      // TODO(api): GET /tickets/my — replace with the final tickets API contract.
      const res = await api.get('/tickets/my');
      const list = ((res.data?.data ?? res.data ?? []) as any[]).map(normalizeTicket).filter(Boolean) as TicketData[];
      setTickets(list);
      for (const ticket of list) {
        if (ticket.status === 'closed') await saveClosedTicket(ticket);
      }
      setClosedTickets(await loadClosedTickets());
    } catch (e: any) {
      setFormError(friendlyError(e, 'دریافت تیکت‌ها ناموفق بود. لطفاً دوباره تلاش کنید.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setClosedTickets(await loadClosedTickets());
      await loadTickets();
    })();
  }, [loadTickets]);

  // TODO(api): GET /tickets/id/:id — fetch the ticket detail and mark replies read.
  const openTicket = async (ticket: TicketData) => {
    setSelected(ticket);
    setReplyText('');
    setReplyAttachment(null);
    setReplyError('');
    if (ticket.status === 'closed') return;
    try {
      const res = await api.get(`/tickets/id/${encodeURIComponent(ticket.id)}`);
      const fresh = normalizeTicket(res.data?.data ?? res.data);
      if (fresh) {
        setSelected(fresh);
        setTickets((current) => current.map((item) => (item.id === fresh.id ? fresh : item)));
      }
    } catch { /* keep the loaded ticket */ }
  };

  const pickFile = async (target: 'new' | 'reply') => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setUploading(true);
      if (target === 'new') setFormError(''); else setReplyError('');
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        name: asset.name || 'attachment',
        type: asset.mimeType || 'application/octet-stream',
      } as any);
      // TODO(api): POST /tickets/upload — upload the attachment and return its URL.
      const res = await api.post('/tickets/upload', form);
      const data = res.data?.data ?? res.data;
      if (!data?.url) throw new Error('آپلود فایل ناموفق بود.');
      const attachment = { url: data.url, name: data.name || asset.name || 'فایل پیوست' };
      if (target === 'new') setNewAttachment(attachment); else setReplyAttachment(attachment);
    } catch (e: any) {
      const msg = friendlyError(e, 'آپلود فایل ناموفق بود. لطفاً دوباره تلاش کنید.');
      if (target === 'new') setFormError(msg); else setReplyError(msg);
    } finally {
      setUploading(false);
    }
  };

  // TODO(api): POST /tickets — connect to the final create-ticket endpoint.
  const createTicket = async () => {
    if (!subject.trim() || !message.trim()) {
      setFormError('موضوع و متن تیکت الزامی است.');
      return;
    }
    setCreating(true);
    setFormError('');
    try {
      await api.post('/tickets', {
        subject: subject.trim(),
        message: message.trim(),
        category: 'Other',
        attachmentUrl: newAttachment?.url || '',
        attachmentName: newAttachment?.name || '',
      });
      setSubject('');
      setMessage('');
      setNewAttachment(null);
      await loadTickets();
    } catch (e: any) {
      setFormError(friendlyError(e, 'ارسال تیکت ناموفق بود. لطفاً بعداً تلاش کنید.'));
    } finally {
      setCreating(false);
    }
  };

  // TODO(api): POST /tickets/:id/messages — connect to the final reply endpoint.
  const submitReply = async () => {
    if (!selected || selected.status === 'closed') return;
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
      const res = await api.get(`/tickets/id/${encodeURIComponent(selected.id)}`);
      const fresh = normalizeTicket(res.data?.data ?? res.data);
      if (fresh) setSelected(fresh);
      await loadTickets();
    } catch (e: any) {
      setReplyError(friendlyError(e, 'ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.'));
    } finally {
      setSending(false);
    }
  };

  // TODO(api): POST /tickets/:id/close — connect to the final close-ticket endpoint.
  const closeTicket = async () => {
    if (!selected || selected.status === 'closed') return;
    setClosing(true);
    try {
      await api.post(`/tickets/${encodeURIComponent(selected.id)}/close`);
      let closed: TicketData = { ...selected, status: 'closed', closedAt: new Date().toISOString() };
      try {
        // TODO(api): GET /tickets/id/:id — read the closed ticket with closedAt.
        const res = await api.get(`/tickets/id/${encodeURIComponent(selected.id)}`);
        const fresh = normalizeTicket(res.data?.data ?? res.data);
        if (fresh) closed = { ...fresh, status: 'closed', closedAt: fresh.closedAt || closed.closedAt };
      } catch { /* local close is enough */ }
      setSelected(closed);
      setClosedTickets(await saveClosedTicket(closed));
      await loadTickets();
    } catch (e: any) {
      setReplyError(friendlyError(e, 'بستن تیکت ناموفق بود.'));
    } finally {
      setClosing(false);
    }
  };

  const formatEditor = (target: 'new' | 'reply', format: 'bold' | 'italic' | 'code' | 'list') => {
    const value = target === 'new' ? message : replyText;
    const currentSelection = target === 'new' ? newSelection : selection;
    const result = applyFormat(value, currentSelection, format);
    if (target === 'new') {
      setMessage(result.text);
      setNewSelection({ start: result.caret, end: result.caret });
      newMessageInputRef.current?.focus();
    } else {
      setReplyText(result.text);
      setSelection({ start: result.caret, end: result.caret });
      replyInputRef.current?.focus();
    }
  };

  const statusBadgeStyle = (status: TicketData['status']) => {
    if (status === 'open') return s.statusOpen;
    if (status === 'in_progress') return s.statusProgress;
    if (status === 'answered') return s.statusAnswered;
    return s.statusClosed;
  };
  const statusTextStyle = (status: TicketData['status']) => {
    if (status === 'open') return s.statusTextOpen;
    if (status === 'in_progress') return s.statusTextProgress;
    if (status === 'answered') return s.statusTextAnswered;
    return s.statusTextClosed;
  };

  const renderClosedSection = () => {
    if (!closedTickets.length) return null;
    return (
      <View style={s.card}>
        <View style={[s.rowHead, { flexDirection: rowDirection }]}>
          <Lock size={17} color={ui.muted} />
          <Text style={s.cardTitle}>تیکت‌های بسته</Text>
        </View>
        {closedTickets.map((ticket) => (
          <Pressable
            key={ticket.id}
            style={s.ticketItem}
            onPress={() => void openTicket(ticket)}
            accessibilityRole="button"
          >
            <View style={[s.itemTop, { flexDirection: rowDirection }]}>
              <Text style={s.itemTitle} numberOfLines={1}>{ticket.subject || 'بدون موضوع'}</Text>
              <Lock size={14} color={ui.muted} />
            </View>
            <Text style={s.itemMeta}>شناسه: {ticket.trackingCode || ticket.id}</Text>
            <Text style={s.itemMeta} numberOfLines={1}>{ticket.lastMessageSummary || 'بدون پیام'}</Text>
            <Text style={s.itemMeta}>تاریخ بستن: {formatDate(ticket.closedAt, true)}</Text>
          </Pressable>
        ))}
      </View>
    );
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + 8 }]}>
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        {selected ? (
          <>
            <View style={s.card}>
              <View style={[s.detailHead, { flexDirection: rowDirection }]}>
                <Pressable style={s.backBtn} onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel="بازگشت">
                  <Text style={s.backBtnText}>بازگشت</Text>
                </Pressable>
                <Pressable
                  style={[s.closeBtn, (selected.status === 'closed' || closing) && s.btnDisabled]}
                  disabled={selected.status === 'closed' || closing}
                  onPress={() => void closeTicket()}
                  accessibilityRole="button"
                >
                  <Lock size={14} color={s.closeBtnText.color} />
                  <Text style={s.closeBtnText}>
                    {selected.status === 'closed' ? 'بسته شده' : closing ? 'در حال بستن...' : 'بستن تیکت'}
                  </Text>
                </Pressable>
              </View>
              <Text style={s.pageTitle}>{selected.subject || 'بدون موضوع'}</Text>
              <View style={[s.metaRow, { flexDirection: rowDirection }]}>
                <View style={[s.statusBadge, statusBadgeStyle(selected.status)]}>
                  <Text style={[s.statusText, statusTextStyle(selected.status)]}>{STATUS_LABELS[selected.status]}</Text>
                </View>
                <Text style={s.itemMeta}>شناسه: {selected.trackingCode || selected.id}</Text>
              </View>
              {selected.status === 'closed' && !!selected.closedAt && (
                <Text style={s.itemMeta}>زمان بسته شدن: {formatDate(selected.closedAt, true)}</Text>
              )}
            </View>

            <View style={s.card}>
              <View style={[s.rowHead, { flexDirection: rowDirection }]}>
                <MessageSquare size={17} color={ui.muted} />
                <Text style={s.cardTitle}>گفتگوها</Text>
              </View>
              <MessageList messages={selected.messages} s={s} />
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>ارسال پاسخ</Text>
              {selected.status === 'closed' ? (
                <View style={s.closedNotice}>
                  <Text style={s.closedNoticeText}>این تیکت بسته شده است و امکان ارسال پاسخ جدید وجود ندارد</Text>
                </View>
              ) : (
                <>
                  <View style={s.rulesBox}>
                    {SUPPORT_RULES.map((rule) => (
                      <Text key={rule} style={s.ruleText}>• {rule}</Text>
                    ))}
                  </View>
                  <View style={[s.toolbar, { flexDirection: rowDirection }]}>
                    <Pressable style={s.toolBtn} onPress={() => formatEditor('reply', 'bold')}><Text style={s.toolBtnText}>B</Text></Pressable>
                    <Pressable style={s.toolBtn} onPress={() => formatEditor('reply', 'italic')}><Text style={s.toolBtnText}>I</Text></Pressable>
                    <Pressable style={s.toolBtn} onPress={() => formatEditor('reply', 'code')}><Text style={s.toolBtnText}>&lt;/&gt;</Text></Pressable>
                    <Pressable style={s.toolBtn} onPress={() => formatEditor('reply', 'list')}><Text style={s.toolBtnText}>لیست</Text></Pressable>
                  </View>
                  <TextInput
                    ref={replyInputRef}
                    style={[s.input, s.textarea]}
                    value={replyText}
                    onChangeText={setReplyText}
                    onSelectionChange={(event) => setSelection(event.nativeEvent.selection)}
                    placeholder="پاسخ خود را بنویسید..."
                    placeholderTextColor={placeholderColor}
                    multiline
                    textAlign={textAlign}
                  />
                  <View style={[s.fileRow, { flexDirection: rowDirection }]}>
                    <Pressable style={s.outlineBtn} disabled={sending || uploading} onPress={() => void pickFile('reply')}>
                      <Paperclip size={15} color={ui.text} />
                      <Text style={s.outlineBtnText}>{uploading ? 'در حال بارگذاری...' : 'انتخاب فایل...'}</Text>
                    </Pressable>
                    {!!replyAttachment && (
                      <View style={s.attachmentChip}>
                        <Text style={s.attachmentChipText} numberOfLines={1}>{replyAttachment.name}</Text>
                        <Pressable onPress={() => setReplyAttachment(null)}><Text style={s.removeText}>✕</Text></Pressable>
                      </View>
                    )}
                  </View>
                  {!!replyError && <Text style={s.errorText}>{replyError}</Text>}
                  <Pressable style={[s.primaryBtn, (sending || uploading) && s.btnDisabled]} disabled={sending || uploading} onPress={() => void submitReply()}>
                    <Send size={16} color={s.primaryBtnText.color} />
                    <Text style={s.primaryBtnText}>{sending ? 'در حال ارسال...' : 'ارسال تیکت'}</Text>
                  </Pressable>
                </>
              )}
            </View>
          </>
        ) : (
          <>
            <View style={s.card}>
              <View style={[s.rowHead, { flexDirection: rowDirection }]}>
                <Plus size={19} color={ui.accent} />
                <Text style={s.pageTitle}>تیکت به ادمین / پشتیبانی</Text>
              </View>
              <TextInput
                style={s.input}
                value={subject}
                onChangeText={setSubject}
                placeholder="موضوع تیکت"
                placeholderTextColor={placeholderColor}
                textAlign={textAlign}
              />
              <View style={[s.toolbar, { flexDirection: rowDirection }]}>
                <Pressable style={s.toolBtn} onPress={() => formatEditor('new', 'bold')}><Text style={s.toolBtnText}>B</Text></Pressable>
                <Pressable style={s.toolBtn} onPress={() => formatEditor('new', 'italic')}><Text style={s.toolBtnText}>I</Text></Pressable>
                <Pressable style={s.toolBtn} onPress={() => formatEditor('new', 'code')}><Text style={s.toolBtnText}>&lt;/&gt;</Text></Pressable>
                <Pressable style={s.toolBtn} onPress={() => formatEditor('new', 'list')}><Text style={s.toolBtnText}>لیست</Text></Pressable>
              </View>
              <TextInput
                ref={newMessageInputRef}
                style={[s.input, s.textarea]}
                value={message}
                onChangeText={setMessage}
                onSelectionChange={(event) => setNewSelection(event.nativeEvent.selection)}
                placeholder="متن تیکت را بنویسید..."
                placeholderTextColor={placeholderColor}
                multiline
                textAlign={textAlign}
              />
              <View style={[s.fileRow, { flexDirection: rowDirection }]}>
                <Pressable style={s.outlineBtn} disabled={creating || uploading} onPress={() => void pickFile('new')}>
                  <Paperclip size={15} color={ui.text} />
                  <Text style={s.outlineBtnText}>{uploading ? 'در حال بارگذاری...' : 'انتخاب فایل...'}</Text>
                </Pressable>
                {!!newAttachment && (
                  <View style={s.attachmentChip}>
                    <Text style={s.attachmentChipText} numberOfLines={1}>{newAttachment.name}</Text>
                    <Pressable onPress={() => setNewAttachment(null)}><Text style={s.removeText}>✕</Text></Pressable>
                  </View>
                )}
              </View>
              {!!formError && <Text style={s.errorText}>{formError}</Text>}
              <Pressable style={[s.primaryBtn, creating && s.btnDisabled]} disabled={creating} onPress={() => void createTicket()}>
                <Send size={16} color={s.primaryBtnText.color} />
                <Text style={s.primaryBtnText}>{creating ? 'در حال ارسال...' : 'ارسال تیکت'}</Text>
              </Pressable>
            </View>

            <View style={s.card}>
              <View style={[s.rowHead, { flexDirection: rowDirection }]}>
                <MessageSquare size={17} color={ui.muted} />
                <Text style={s.cardTitle}>تیکت‌های من</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={ui.accent} />
              ) : activeTickets.length === 0 ? (
                <Text style={s.emptyText}>تیکت فعالی ندارید.</Text>
              ) : (
                activeTickets.map((ticket) => (
                  <Pressable key={ticket.id} style={s.ticketItem} onPress={() => void openTicket(ticket)} accessibilityRole="button">
                    <View style={[s.itemTop, { flexDirection: rowDirection }]}>
                      <Text style={s.itemTitle} numberOfLines={1}>{ticket.subject}</Text>
                      <View style={[s.badgeRow, { flexDirection: rowDirection }]}>
                        {ticket.unreadCount > 0 && (
                          <View style={s.unreadBadge}>
                            <Text style={s.unreadBadgeText}>{ticket.unreadCount}</Text>
                          </View>
                        )}
                        <View style={[s.statusBadge, statusBadgeStyle(ticket.status)]}>
                          <Text style={[s.statusText, statusTextStyle(ticket.status)]}>{STATUS_LABELS[ticket.status]}</Text>
                        </View>
                      </View>
                    </View>
                    <Text style={s.itemMeta} numberOfLines={1}>{ticket.lastMessageSummary || 'بدون پیام'}</Text>
                    <Text style={s.itemMeta}>شناسه: {ticket.trackingCode || ticket.id} · {formatDate(ticket.createdAt)}</Text>
                  </Pressable>
                ))
              )}
            </View>
          </>
        )}

        {renderClosedSection()}
      </ScrollView>
    </View>
  );
}

const createStyles = (ui: Ui, isDark: boolean, align: 'left' | 'right', row: 'row' | 'row-reverse') => StyleSheet.create({
  root: { flex: 1, backgroundColor: ui.bg },
  content: { paddingHorizontal: 16, gap: 14 },
  card: { backgroundColor: ui.surface, borderRadius: 18, borderWidth: 1, borderColor: ui.border, padding: 15, gap: 12 },
  rowHead: { alignItems: 'center', gap: 8 },
  pageTitle: { color: ui.text, fontSize: 18, fontWeight: '800', flex: 1, textAlign: align },
  cardTitle: { color: ui.text, fontSize: 15, fontWeight: '800', textAlign: align },
  detailHead: { alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  backBtn: { borderRadius: 10, borderWidth: 1, borderColor: ui.border, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: ui.surfaceAlt },
  backBtnText: { color: ui.text, fontSize: 12, fontWeight: '800' },
  closeBtn: { flexDirection: row, alignItems: 'center', gap: 6, borderRadius: 10, borderWidth: 1, borderColor: isDark ? '#7F1D1D' : '#FECACA', backgroundColor: isDark ? '#2A1414' : '#FEF2F2', paddingHorizontal: 12, paddingVertical: 8 },
  closeBtnText: { color: isDark ? '#FECACA' : '#991B1B', fontSize: 12, fontWeight: '800' },
  metaRow: { alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  itemTop: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgeRow: { alignItems: 'center', gap: 6 },
  unreadBadge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  unreadBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  statusBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1 },
  statusOpen: { backgroundColor: isDark ? '#422006' : '#FEF3C7', borderColor: isDark ? '#854D0E' : '#FCD34D' },
  statusProgress: { backgroundColor: isDark ? '#082F49' : '#E0F2FE', borderColor: isDark ? '#075985' : '#7DD3FC' },
  statusAnswered: { backgroundColor: isDark ? '#052E2B' : '#ECFDF5', borderColor: isDark ? '#065F46' : '#6EE7B7' },
  statusClosed: { backgroundColor: ui.surfaceAlt, borderColor: ui.border },
  statusText: { fontSize: 11, fontWeight: '800' },
  statusTextOpen: { color: isDark ? '#FDE68A' : '#78350F' },
  statusTextProgress: { color: isDark ? '#BAE6FD' : '#075985' },
  statusTextAnswered: { color: isDark ? '#A7F3D0' : '#065F46' },
  statusTextClosed: { color: ui.muted },
  input: { borderWidth: 1, borderColor: ui.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, backgroundColor: ui.surfaceAlt, color: ui.text },
  textarea: { minHeight: 96, textAlignVertical: 'top' },
  primaryBtn: { flexDirection: row, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, backgroundColor: ui.accent, paddingVertical: 12, paddingHorizontal: 16 },
  primaryBtnText: { color: '#04140E', fontWeight: '800', fontSize: 14 },
  outlineBtn: { flexDirection: row, alignItems: 'center', gap: 6, borderRadius: 12, borderWidth: 1, borderColor: ui.border, backgroundColor: ui.surface, paddingVertical: 10, paddingHorizontal: 14 },
  outlineBtnText: { color: ui.text, fontWeight: '800', fontSize: 13 },
  btnDisabled: { opacity: 0.5 },
  fileRow: { alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  attachmentChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ui.surfaceAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '70%' },
  attachmentChipText: { color: ui.text, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  removeText: { color: ui.danger, fontSize: 14, fontWeight: '800' },
  errorText: { color: ui.danger, fontSize: 12, fontWeight: '700', textAlign: align },
  emptyBox: { borderWidth: 1, borderStyle: 'dashed', borderColor: ui.border, borderRadius: 12, padding: 18, alignItems: 'center' },
  emptyText: { color: ui.muted, fontSize: 13, textAlign: 'center' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: ui.border },
  dividerText: { color: ui.muted, fontSize: 11, fontWeight: '700' },
  bubbleUser: { maxWidth: '88%', marginLeft: 'auto', marginRight: 0, backgroundColor: isDark ? '#1D4ED8' : '#2563EB', borderRadius: 14, borderWidth: 1, borderColor: isDark ? '#1E40AF' : '#1D4ED8', padding: 12, gap: 6 },
  bubbleAdmin: { maxWidth: '88%', marginRight: 'auto', marginLeft: 0, backgroundColor: isDark ? '#374151' : '#E5E7EB', borderRadius: 14, borderWidth: 1, borderColor: isDark ? '#4B5563' : '#D1D5DB', padding: 12, gap: 6 },
  bubbleHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  bubbleSender: { fontSize: 12, fontWeight: '800', color: ui.text },
  bubbleTime: { fontSize: 10, color: ui.muted },
  bubbleTextUser: { color: '#FFFFFF', fontSize: 14, lineHeight: 24, textAlign: align },
  bubbleTextAdmin: { color: isDark ? '#F3F4F6' : '#1F2937', fontSize: 14, lineHeight: 24, textAlign: align },
  attachmentLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  link: { color: ui.blue, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline', flexShrink: 1 },
  rulesBox: { backgroundColor: ui.surfaceAlt, borderRadius: 12, borderWidth: 1, borderColor: ui.border, padding: 12, gap: 6 },
  ruleText: { color: ui.text, fontSize: 12, lineHeight: 21, textAlign: align },
  toolbar: { alignItems: 'center', flexWrap: 'wrap', gap: 6, backgroundColor: ui.surfaceAlt, borderRadius: 10, padding: 6 },
  toolBtn: { minWidth: 38, alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: ui.border, backgroundColor: ui.surface, paddingHorizontal: 10, paddingVertical: 7 },
  toolBtnText: { color: ui.text, fontSize: 12, fontWeight: '800' },
  closedNotice: { backgroundColor: isDark ? '#2A1414' : '#FEF2F2', borderRadius: 12, borderWidth: 1, borderColor: isDark ? '#7F1D1D' : '#FECACA', padding: 12 },
  closedNoticeText: { color: isDark ? '#FECACA' : '#991B1B', fontSize: 13, fontWeight: '700', lineHeight: 22, textAlign: align },
  ticketItem: { borderWidth: 1, borderColor: ui.border, borderRadius: 14, backgroundColor: ui.surfaceAlt, padding: 12, gap: 5, marginTop: 8 },
  itemTitle: { color: ui.text, fontSize: 14, fontWeight: '800', flex: 1 },
  itemMeta: { color: ui.muted, fontSize: 11, lineHeight: 18 },
});
