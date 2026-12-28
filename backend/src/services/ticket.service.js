import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';
import { createNotification } from './notification.service.js';

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN'];
const TICKET_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  ANSWERED: 'answered',
  CLOSED: 'closed',
  RESOLVED: 'closed',
};

/** Normalize stored status for API consumers (always lowercase). */
export function normalizeTicketStatus(status) {
  return TICKET_STATUS[String(status || 'OPEN').toUpperCase()] || 'open';
}

/** Map a message sender type to the public sender role. */
function senderRoleOf(senderType) {
  const value = String(senderType || 'User').toLowerCase();
  if (value === 'user') return 'user';
  if (value.includes('super')) return 'super_admin';
  if (value === 'admin' || value === 'support') return 'admin';
  return 'user';
}

function isClosedStatus(status) {
  const value = String(status || '').toUpperCase();
  return value === 'CLOSED' || value === 'RESOLVED';
}

function dateDividerOf(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function genTrackingCode() {
  const year = new Date().getFullYear();
  const seq = Math.floor(Math.random() * 900000) + 100000;
  return `TKT-${year}-${seq}`;
}

/** Resolve display names for message senders without failing when users are gone. */
async function loadSenderNames(messages, ticketUser = null) {
  const names = {};
  if (ticketUser?.name) names[ticketUser.id] = ticketUser.name;
  const adminIds = [...new Set((messages || [])
    .filter((m) => senderRoleOf(m.senderType) !== 'user' && m.senderId)
    .map((m) => m.senderId))];
  if (adminIds.length && prisma.user?.findMany) {
    try {
      const users = await prisma.user.findMany({
        where: { id: { in: adminIds } },
        select: { id: true, name: true },
      });
      for (const user of users) names[user.id] = user.name || '';
    } catch { /* name lookup is optional */ }
  }
  return names;
}

/**
 * Convert a database ticket into the public ticketData shape used by every
 * client (web and mobile).
 */
export function serializeTicket(ticket, { unreadRole = 'user', senderNames = {} } = {}) {
  const names = { ...(ticket.user?.name ? { [ticket.user.id]: ticket.user.name } : {}), ...senderNames };
  const messages = (ticket.messages || []).map((m) => {
    const senderRole = senderRoleOf(m.senderType);
    const attachmentUrl = m.attachments?.url || m.attachments?.attachmentUrl || m.attachmentUrl || '';
    return {
      id: m.id,
      senderId: m.senderId || '',
      senderName: names[m.senderId] || (senderRole === 'user'
        ? (ticket.user?.name || ticket.user?.fullName || 'کاربر')
        : senderRole === 'super_admin' ? 'مدیر ارشد' : 'پشتیبان'),
      senderRole,
      text: m.message || '',
      attachmentUrl,
      attachmentName: m.attachments?.name || m.attachments?.fileName || '',
      createdAt: m.createdAt,
      readAt: m.readAt || null,
      dateDivider: dateDividerOf(m.createdAt),
    };
  });
  const unreadCount = messages.filter((m) => (
    unreadRole === 'admin'
      ? m.senderRole === 'user' && !m.readAt
      : m.senderRole !== 'user' && !m.readAt
  )).length;
  const lastMessage = messages.length ? messages[messages.length - 1] : null;
  return {
    id: ticket.id,
    trackingCode: ticket.trackingCode || '',
    subject: ticket.subject || '',
    status: normalizeTicketStatus(ticket.status),
    closedAt: ticket.closedAt || null,
    closedById: ticket.closedById || null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    repliesAt: ticket.repliedAt || null,
    priority: ticket.priority || 'Normal',
    category: ticket.category || 'Other',
    user: ticket.user
      ? { id: ticket.user.id, name: ticket.user.name || ticket.user.fullName || '', email: ticket.user.email || '', phoneNumber: ticket.user.phoneNumber || '' }
      : null,
    unreadCount,
    lastMessageSummary: lastMessage ? String(lastMessage.text || '').slice(0, 140) : '',
    messages,
  };
}

async function notifyAdmins({ title, body, link = '/admin/tickets' }) {
  try {
    if (!prisma.user?.findMany) return;
    const admins = await prisma.user.findMany({
      where: { role: { in: ADMIN_ROLES }, isActive: true },
      select: { id: true },
    });
    await Promise.all(admins.map((admin) => createNotification({
      userId: admin.id,
      type: 'TICKET',
      title,
      body,
      link,
    })));
  } catch { /* notification delivery must never block ticket actions */ }
}

async function notifyUser({ userId, title, body, link = '/tickets' }) {
  if (!userId) return;
  try {
    await createNotification({ userId, type: 'TICKET', title, body, link });
  } catch { /* ignore delivery errors */ }
}

function normalizeAttachment(body = {}) {
  const url = body.attachmentUrl || body.attachments?.url || body.attachments?.attachmentUrl || '';
  const name = body.attachmentName || body.attachments?.name || '';
  if (!url) return null;
  return { url: String(url), name: String(name || '') };
}

export async function createTicket(body = {}, userId = null) {
  const subject = String(body.subject || '').trim();
  const message = String(body.message || body.body || '').trim();
  if (!subject || !message) throw new AppError(400, 'VALIDATION_ERROR', 'موضوع و متن تیکت الزامی است.');
  const category = body.category || 'Other';
  const guestIdentifier = body.guest_identifier || body.guestIdentifier || null;
  const attachment = normalizeAttachment(body);

  let trackingCode = genTrackingCode();
  for (let i = 0; i < 5; i++) {
    const exists = await prisma.supportTicket.findUnique({ where: { trackingCode } });
    if (!exists) break;
    trackingCode = genTrackingCode();
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      userId: userId || null,
      guestIdentifier: userId ? null : (guestIdentifier || null),
      subject,
      message,
      category,
      status: 'OPEN',
      priority: 'Normal',
      trackingCode,
    },
  });

  // The first message is part of the conversation history.
  await prisma.supportTicketMessage.create({
    data: {
      ticketId: ticket.id,
      senderType: 'User',
      senderId: userId || null,
      message,
      attachments: attachment || undefined,
    },
  });

  await notifyAdmins({
    title: 'تیکت جدید',
    body: `تیکت جدید «${subject}» ثبت شد.`,
    link: `/admin/tickets?id=${encodeURIComponent(ticket.id)}`,
  });
  await logEvent({ userId, action: 'TICKET_CREATED', entity: 'SupportTicket', entityId: ticket.id });
  return { ticket_id: ticket.id, tracking_code: trackingCode };
}

export async function listMyTickets(userId) {
  if (!userId) return [];
  const tickets = await prisma.supportTicket.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
    },
  });
  const result = [];
  for (const ticket of tickets) {
    const senderNames = await loadSenderNames(ticket.messages, ticket.user);
    result.push(serializeTicket(ticket, { unreadRole: 'user', senderNames }));
  }
  return result;
}

export async function countMyUnreadTickets(userId) {
  if (!userId) return 0;
  try {
    return await prisma.supportTicket.count({
      where: {
        userId,
        messages: { some: { senderType: { in: ['Admin', 'SuperAdmin', 'Support'] }, readAt: null } },
      },
    });
  } catch {
    return 0;
  }
}

/** Ticket detail for its owner. Opening the ticket marks admin replies as read. */
export async function getTicketForUser(userId, ticketId) {
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: ticketId, userId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
    },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  await prisma.supportTicketMessage.updateMany({
    where: { ticketId, senderType: { not: 'User' }, readAt: null },
    data: { readAt: new Date() },
  }).catch(() => {});
  const fresh = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
    },
  });
  const senderNames = await loadSenderNames(fresh.messages, fresh.user);
  return serializeTicket(fresh, { unreadRole: 'user', senderNames });
}

export async function getTicketByTrackingCode(code) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { trackingCode: code },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
    },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  const senderNames = await loadSenderNames(ticket.messages, ticket.user);
  // Same public shape as the list and owner-detail endpoints.
  return serializeTicket(ticket, { unreadRole: 'user', senderNames });
}

export async function addMessageToTicket(ticketId, body, senderType, senderId) {
  const message = String(body.message || body.body || '').trim();
  if (!message) throw new AppError(400, 'VALIDATION_ERROR', 'متن پیام الزامی است.');
  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    include: { user: { select: { id: true, name: true } } },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  if (isClosedStatus(ticket.status)) {
    throw new AppError(400, 'TICKET_CLOSED', 'این تیکت بسته شده است و امکان ارسال پاسخ جدید وجود ندارد');
  }
  const role = senderRoleOf(senderType);
  const attachment = normalizeAttachment(body);
  const msg = await prisma.supportTicketMessage.create({
    data: {
      ticketId,
      senderType,
      senderId: senderId || null,
      message,
      attachments: attachment || undefined,
      // A new message is unread for the opposite side until they open the ticket.
      readAt: null,
    },
  });

  // The reply is also stored on the ticket row for legacy dashboard views.
  const now = new Date();
  const nextStatus = role === 'user' ? 'IN_PROGRESS' : 'ANSWERED';
  const updateData = { status: nextStatus, updatedAt: now };
  if (role !== 'user') {
    updateData.reply = message;
    updateData.repliedAt = now;
    updateData.repliedById = senderId || null;
  }
  await prisma.supportTicket.update({ where: { id: ticketId }, data: updateData });

  // Mark the other side's messages as read when this side answers.
  await prisma.supportTicketMessage.updateMany({
    where: role === 'user'
      ? { ticketId, senderType: { not: 'User' }, readAt: null }
      : { ticketId, senderType: 'User', readAt: null },
    data: { readAt: now },
  }).catch(() => {});

  if (role === 'user') {
    await notifyAdmins({
      title: 'پاسخ جدید کاربر در تیکت',
      body: `کاربر به تیکت «${ticket.subject}» پاسخ داد.`,
      link: `/admin/tickets?id=${encodeURIComponent(ticketId)}`,
    });
  } else {
    await notifyUser({
      userId: ticket.userId,
      title: 'پاسخ جدید پشتیبانی',
      body: `به تیکت «${ticket.subject}» پاسخ داده شد.`,
      link: `/tickets?ticket=${encodeURIComponent(ticketId)}`,
    });
  }
  return msg;
}

/**
 * Close a ticket. Allowed for the ticket owner and for admin/super-admin.
 * The close time is stored, the opposite side is notified and the ticket
 * becomes read-only for every role.
 */
export async function closeTicket({ ticketId, actor = {}, isAdmin = false } = {}) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    include: { user: { select: { id: true, name: true } } },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  if (!isAdmin && (!actor.id || ticket.userId !== actor.id)) {
    throw new AppError(403, 'FORBIDDEN', 'اجازه بستن این تیکت را ندارید');
  }
  if (isClosedStatus(ticket.status)) {
    return { ...ticket, status: 'CLOSED', alreadyClosed: true };
  }
  const closedAt = new Date();
  const updated = await prisma.supportTicket.update({
    where: { id: ticketId },
    data: { status: 'CLOSED', closedAt, closedById: actor.id || null },
  });
  await prisma.supportTicketMessage.updateMany({
    where: { ticketId, readAt: null },
    data: { readAt: closedAt },
  }).catch(() => {});

  if (isAdmin) {
    await notifyUser({
      userId: ticket.userId,
      title: 'تیکت بسته شد',
      body: `تیکت «${ticket.subject}» توسط پشتیبانی بسته شد.`,
      link: `/tickets?ticket=${encodeURIComponent(ticketId)}`,
    });
  } else {
    await notifyAdmins({
      title: 'تیکت توسط کاربر بسته شد',
      body: `کاربر تیکت «${ticket.subject}» را بست.`,
      link: `/admin/tickets?id=${encodeURIComponent(ticketId)}`,
    });
  }
  await logEvent({ userId: actor.id, action: isAdmin ? 'ADMIN_TICKET_CLOSED' : 'TICKET_CLOSED', entity: 'SupportTicket', entityId: ticketId });
  return updated;
}
