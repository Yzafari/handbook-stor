// Shared helpers for the ticket pages (user + admin).
import { formatJalaliDate } from './format.js';

export const CLOSED_TICKETS_KEY = 'closed_tickets_v1';

export const TICKET_STATUS_LABELS = {
  open: 'در حال بررسی',
  in_progress: 'در حال بررسی',
  answered: 'پاسخ داده شده',
  closed: 'بسته شده',
};

export const SENDER_ROLE_LABELS = {
  user: 'کاربر',
  admin: 'پشتیبان',
  super_admin: 'مدیر ارشد',
};

/** Map any server status to the four public ticket statuses. */
export function normalizeTicketStatus(status) {
  const value = String(status || 'OPEN').toUpperCase();
  if (value === 'CLOSED' || value === 'RESOLVED') return 'closed';
  if (value === 'ANSWERED') return 'answered';
  if (value === 'IN_PROGRESS' || value === 'PENDING') return 'in_progress';
  return 'open';
}

function normalizeSenderRole(value) {
  const role = String(value || 'user').toLowerCase();
  if (role === 'admin' || role === 'support') return 'admin';
  if (role.includes('super')) return 'super_admin';
  return 'user';
}

export function formatTicketDate(value, withTime = false) {
  if (!value) return '—';
  return formatJalaliDate(value, withTime ? { hour: '2-digit', minute: '2-digit' } : {});
}

function buildDateDivider(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatJalaliDate(date);
}

/**
 * Convert any API ticket into one stable shape:
 * { id, trackingCode, subject, status, closedAt, messages, ... }
 */
export function normalizeTicket(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawMessages = Array.isArray(raw.messages) && raw.messages.length > 0
    ? raw.messages
    : (raw.message
      ? [{
          senderName: raw.user?.fullName || raw.user?.name || raw.userName || 'کاربر',
          senderRole: 'user',
          text: raw.message,
          createdAt: raw.createdAt,
        }]
      : []);
  const messages = rawMessages.map((message, index) => {
    const senderRole = normalizeSenderRole(message.senderRole || message.senderType);
    const createdAt = message.createdAt || raw.createdAt || null;
    return {
      id: message.id || `${raw.id}-m-${index}`,
      senderName: message.senderName
        || (senderRole === 'user'
          ? (raw.user?.fullName || raw.user?.name || raw.userName || 'کاربر')
          : senderRole === 'super_admin' ? 'مدیر ارشد' : 'پشتیبان'),
      senderRole,
      text: message.text || message.message || '',
      attachmentUrl: message.attachmentUrl || message.attachments?.url || '',
      attachmentName: message.attachmentName || message.attachments?.name || '',
      createdAt,
      readAt: message.readAt || null,
      // Always show the Jalali day as the conversation divider.
      dateDivider: buildDateDivider(createdAt) || message.dateDivider || '',
    };
  });
  const last = messages[messages.length - 1];
  const status = normalizeTicketStatus(raw.status);
  return {
    id: raw.id || '',
    trackingCode: raw.trackingCode || raw.tracking_code || '',
    subject: raw.subject || '',
    status,
    closedAt: raw.closedAt || raw.closed_at || (status === 'closed' ? raw.updatedAt || null : null),
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
    category: raw.category || '',
    priority: raw.priority || '',
    user: raw.user || null,
    guestIdentifier: raw.guestIdentifier || raw.guest_identifier || null,
    unreadCount: Number(raw.unreadCount) || 0,
    lastMessageSummary: raw.lastMessageSummary || last?.text?.slice(0, 140) || '',
    messages,
  };
}

/** Read saved closed tickets from local storage (survives reloads). */
export function loadClosedTickets() {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CLOSED_TICKETS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeTicket).filter(Boolean);
  } catch {
    return [];
  }
}

function persistClosedTickets(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLOSED_TICKETS_KEY, JSON.stringify(list));
  } catch { /* storage may be full or blocked */ }
}

function completeness(ticket) {
  return (ticket.messages?.length || 0) + (ticket.closedAt ? 1 : 0) + (ticket.subject ? 1 : 0);
}

/**
 * Save one closed ticket locally. When the same id already exists, keep the
 * more complete version (server data replaces stale local data and vice versa).
 */
export function saveClosedTicket(rawTicket) {
  const ticket = normalizeTicket(rawTicket);
  if (!ticket || !ticket.id) return loadClosedTickets();
  const list = loadClosedTickets();
  const index = list.findIndex((item) => item.id === ticket.id);
  const stored = {
    id: ticket.id,
    trackingCode: ticket.trackingCode,
    subject: ticket.subject,
    status: 'closed',
    closedAt: ticket.closedAt || new Date().toISOString(),
    messages: ticket.messages,
    lastMessageSummary: ticket.lastMessageSummary,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
  if (index === -1) {
    list.unshift(stored);
  } else {
    const existing = list[index];
    list[index] = completeness(stored) >= completeness(existing)
      ? { ...existing, ...stored, messages: stored.messages.length ? stored.messages : existing.messages }
      : { ...stored, ...existing, closedAt: existing.closedAt || stored.closedAt };
  }
  persistClosedTickets(list);
  return list;
}

/** Merge a list of server tickets, storing every closed one locally. */
export function mergeClosedTickets(tickets = []) {
  for (const ticket of tickets) {
    if (ticket && normalizeTicketStatus(ticket.status) === 'closed') saveClosedTicket(ticket);
  }
  return loadClosedTickets();
}

/** Wrap/replace the selected text with editor markup (B / I / code / list). */
export function applyEditorFormat(text, selectionStart, selectionEnd, format) {
  const source = String(text || '');
  const start = selectionStart ?? source.length;
  const end = selectionEnd ?? source.length;
  const selected = source.slice(start, end) || 'متن';
  let insertion = selected;
  if (format === 'bold') insertion = `**${selected}**`;
  else if (format === 'italic') insertion = `*${selected}*`;
  else if (format === 'code') insertion = `\`${selected}\``;
  else if (format === 'list') insertion = `- ${selected.split('\n').join('\n- ')}`;
  const nextText = `${source.slice(0, start)}${insertion}${source.slice(end)}`;
  const caret = start + insertion.length;
  return { text: nextText, selectionStart: caret, selectionEnd: caret };
}
