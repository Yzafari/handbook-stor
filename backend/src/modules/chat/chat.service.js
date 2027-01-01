import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { createNotification } from '../../services/notification.service.js';
import logger from '../../utils/logger.util.js';
import {
  CHAT_MESSAGE_SELECT,
  formatChatMessage,
  validateMessagePayload,
  validateTopic,
  resolveMentions,
} from './chat.shared.js';

const PUBLIC_CONVERSATION_TITLE = 'گفت‌وگوی عمومی همکاران صنعت برق';
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

function normalizeLimit(value, fallback = 30, max = 100) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(Math.floor(num), max);
}

function publicRoom(conversationId) {
  return `public:${conversationId}`;
}

function isAdmin(role) {
  return ADMIN_ROLES.has(String(role || '').toUpperCase());
}

async function publishRoomSafe(room, event, payload) {
  try {
    const { publishToRoom } = await import('../../services/realtime.service.js');
    publishToRoom(room, event, payload);
  } catch {
    /* realtime is optional */
  }
}

async function removeUserFromRoomSafe(userId, room) {
  try {
    const { removeUserFromRoom } = await import('../../services/realtime.service.js');
    removeUserFromRoom(userId, room);
  } catch {
    /* realtime is optional */
  }
}

export async function ensurePublicConversation(db = prisma) {
  const existing = await db.conversation.findFirst({
    where: { kind: 'PUBLIC' },
    select: { id: true, title: true, isClosed: true, kind: true },
  });
  if (existing) return existing;

  try {
    return await db.conversation.create({
      data: { kind: 'PUBLIC', title: PUBLIC_CONVERSATION_TITLE },
      select: { id: true, title: true, isClosed: true, kind: true },
    });
  } catch (error) {
    const retry = await db.conversation.findFirst({
      where: { kind: 'PUBLIC' },
      select: { id: true, title: true, isClosed: true, kind: true },
    });
    if (retry) return retry;
    throw error;
  }
}

async function readPublicMembership({ db = prisma, conversationId, userId }) {
  return db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { id: true, status: true, joinedAt: true, leftAt: true },
  });
}

export async function getPublicChat({ userId, db = prisma }) {
  const conversation = await ensurePublicConversation(db);
  const membership = userId
    ? await readPublicMembership({ db, conversationId: conversation.id, userId })
    : null;
  const status = membership?.status ?? null;
  const isClosed = Boolean(conversation.isClosed);
  const canRead = status === 'ACTIVE' && !isClosed;
  return {
    conversationId: conversation.id,
    title: conversation.title,
    isClosed,

    membership: {
      status,
      isMember: canRead,
      disabledByAdmin: status === 'DISABLED',
      joinedAt: membership?.joinedAt ?? null,
      leftAt: membership?.leftAt ?? null,
    },
    canRead,
    canWrite: canRead,
  };
}

export async function joinPublicChat({ userId, db = prisma }) {
  if (!userId) {
    throw new AppError(401, 'UNAUTHORIZED', 'برای ورود به گفت‌وگو باید وارد حساب شوید');
  }
  const conversation = await ensurePublicConversation(db);
  const existing = await readPublicMembership({ db, conversationId: conversation.id, userId });

  if (existing?.status === 'DISABLED') {
    throw new AppError(
      403,
      'PUBLIC_CHAT_DISABLED',
      'عضویت شما در گفت‌وگوی عمومی توسط مدیر غیرفعال شده است'
    );
  }

  if (existing?.status === 'ACTIVE') {
    return {
      conversationId: conversation.id,
      status: 'ACTIVE',
      alreadyActive: true,
      joinedAt: existing.joinedAt,
    };
  }

  const now = new Date();
  const saved = await db.conversationMember.upsert({
    where: { conversationId_userId: { conversationId: conversation.id, userId } },
    create: { conversationId: conversation.id, userId, status: 'ACTIVE', joinedAt: now, leftAt: null },
    update: { status: 'ACTIVE', joinedAt: now, leftAt: null },
    select: { id: true, conversationId: true, userId: true, status: true, joinedAt: true, leftAt: true },
  });

  await publishRoomSafe(publicRoom(conversation.id), 'chat.member.updated', {
    conversationId: conversation.id,
    userId,
    status: 'ACTIVE',
  });

  return { ...saved, alreadyActive: false };
}

export async function leavePublicChat({ userId, db = prisma }) {
  const conversation = await ensurePublicConversation(db);
  const existing = await readPublicMembership({ db, conversationId: conversation.id, userId });
  if (!existing || existing.status !== 'ACTIVE') {
    throw new AppError(409, 'PUBLIC_CHAT_NOT_ACTIVE', 'شما عضو فعال گفت‌وگوی عمومی نیستید');
  }
  await db.conversationMember.update({
    where: { id: existing.id },
    data: { status: 'LEFT', leftAt: new Date() },
  });
  await removeUserFromRoomSafe(userId, publicRoom(conversation.id));
  await publishRoomSafe(publicRoom(conversation.id), 'chat.member.updated', {
    conversationId: conversation.id,
    userId,
    status: 'LEFT',
  });
  return { conversationId: conversation.id, status: 'LEFT' };
}

export async function getPublicChatAccess({ db = prisma, userId }) {
  if (!userId) {
    throw new AppError(401, 'UNAUTHORIZED', 'برای دسترسی به گفت‌وگو باید وارد حساب شوید');
  }
  const conversation = await ensurePublicConversation(db);
  if (conversation.isClosed) {
    throw new AppError(
      403,
      'PUBLIC_CHAT_CLOSED',
      'گفت‌وگوی عمومی توسط مدیر غیرفعال شده است'
    );
  }
  const membership = await readPublicMembership({ db, conversationId: conversation.id, userId });
  if (membership?.status === 'DISABLED') {
    throw new AppError(
      403,
      'PUBLIC_CHAT_DISABLED',
      'عضویت شما در گفت‌وگوی عمومی توسط مدیر غیرفعال شده است'
    );
  }
  if (membership?.status !== 'ACTIVE') {
    throw new AppError(
      403,
      'PUBLIC_CHAT_MEMBERSHIP_REQUIRED',
      'ابتدا در گفت‌وگوی عمومی همکاران عضو شوید'
    );
  }
  return { conversationId: conversation.id, conversation };
}

export async function listPublicParticipants({ userId, db = prisma }) {
  const { conversationId } = await getPublicChatAccess({ db, userId });
  const members = await db.conversationMember.findMany({
    where: { conversationId, status: 'ACTIVE', user: { isActive: true } },
    orderBy: { joinedAt: 'asc' },
    take: 500,
    select: {
      userId: true,
      user: { select: { id: true, name: true, avatarUrl: true, jobRole: true, chatAlias: true } },
    },
  });
  return members.map((member) => ({
    id: member.user.id,
    name: member.user.name,
    avatarUrl: member.user.avatarUrl,
    jobRole: member.user.jobRole,
    chatAlias: member.user.chatAlias,
  }));
}

export async function listPublicMessages({ userId, cursor, limit, db = prisma }) {
  const { conversationId } = await getPublicChatAccess({ db, userId });
  const take = normalizeLimit(limit);

  let cursorMessage = null;
  if (cursor) {
    cursorMessage = await db.conversationMessage.findFirst({
      where: { id: cursor, conversationId },
      select: { id: true, createdAt: true },
    });
    if (!cursorMessage) {
      throw new AppError(400, 'INVALID_MESSAGE_CURSOR', 'نشانگر تاریخچه پیام معتبر نیست');
    }
  }

  const where = {
    conversationId,
    ...(cursorMessage
      ? {
          OR: [
            { createdAt: { lt: cursorMessage.createdAt } },
            { createdAt: cursorMessage.createdAt, id: { lt: cursorMessage.id } },
          ],
        }
      : {}),
  };

  const messages = await db.conversationMessage.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
    select: CHAT_MESSAGE_SELECT,
  });

  const hasMore = messages.length > take;
  const page = hasMore ? messages.slice(0, take) : messages;
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  return {
    items: page.slice().reverse().map(formatChatMessage),
    nextCursor,
    hasMore,
  };
}

export async function sendPublicMessage({ userId, payload = {}, db = prisma }) {
  const { conversationId } = await getPublicChatAccess({ db, userId });
  const type = payload.type;
  const topic = validateTopic(payload.topic, { isProjectConversation: false });
  const normalized = validateMessagePayload({
    content: payload.content,
    type,
    attachments: payload.attachments,
    metadata: payload.metadata,
  });

  const mentions = await resolveMentions({
    db,
    conversationId,
    content: normalized.content,
    mentionedUserIds: payload.mentionedUserIds,
  });

  const message = await db.conversationMessage.create({
    data: {
      conversationId,
      senderId: userId,
      content: normalized.content,
      type: normalized.type,
      topic,
      attachments: normalized.attachments ?? undefined,
      metadata: normalized.metadata ?? undefined,
      mentions,
    },
    select: CHAT_MESSAGE_SELECT,
  });

  const formatted = formatChatMessage(message);

  await publishRoomSafe(publicRoom(conversationId), 'chat.message.created', {
    scope: 'public',
    conversationId,
    message: formatted,
  });

  try {
    const sender = await db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    }).catch(() => null);
    const isAdminSender = sender?.role === 'ADMIN' || sender?.role === 'SUPER_ADMIN';
    const members = await db.conversationMember.findMany({
      where: {
        conversationId,
        status: 'ACTIVE',
        userId: { not: userId },
        user: { is: { isActive: true } },
      },
      select: { userId: true },
    });
    const senderName = message.sender?.name || 'یکی از همکاران';
    for (const member of members) {
      const isMentioned = mentions.includes(member.userId);
      await createNotification({
        userId: member.userId,
        type: isMentioned
          ? 'CHAT_MENTION'
          : (isAdminSender ? 'CHAT_MESSAGE' : 'PUBLIC_CHAT_MESSAGE'),
        title: isMentioned
          ? `${senderName} شما را در گفت‌وگوی همکاران صدا زد`
          : 'پیام جدید در گفت‌وگوی همکاران',
        body: isMentioned
          ? 'در گفت‌وگوی عمومی همکاران به شما اشاره شد.'
          : `${senderName} پیام جدیدی در گفت‌وگوی عمومی ارسال کرد.`,
        link: '/chat',
        targetType: 'PUBLIC_CHAT',
        targetId: message.id,
        metadata: { conversationId },
      });
    }
  } catch (error) {
    logger.error('Public chat notification dispatch failed', { error: error?.message });
  }

  return formatted;
}

export async function editPublicMessage({ userId, messageId, payload = {}, db = prisma }) {
  const { conversationId } = await getPublicChatAccess({ db, userId });
  if (!messageId) {
    throw new AppError(400, 'INVALID_MESSAGE_ID', 'شناسه پیام معتبر نیست');
  }
  const content = String(payload.content ?? '').trim();
  if (!content || content.length > 10000) {
    throw new AppError(400, 'INVALID_MESSAGE_CONTENT', 'متن پیام خالی یا بیش از حد طولانی است');
  }

  const message = await db.conversationMessage.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true, senderId: true, deletedAt: true },
  });
  if (!message) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'پیام موردنظر پیدا نشد');
  if (message.deletedAt) throw new AppError(409, 'MESSAGE_ALREADY_DELETED', 'این پیام قبلاً حذف شده است');
  if (message.senderId !== userId) {
    throw new AppError(403, 'MESSAGE_EDIT_FORBIDDEN', 'فقط نویسنده پیام می‌تواند آن را ویرایش کند');
  }

  const updated = await db.conversationMessage.update({
    where: { id: message.id },
    data: { content, editedAt: new Date() },
    select: CHAT_MESSAGE_SELECT,
  });
  const formatted = formatChatMessage(updated);
  await publishRoomSafe(publicRoom(conversationId), 'chat.message.updated', {
    scope: 'public',
    conversationId,
    message: formatted,
  });
  return formatted;
}

export async function deletePublicMessage({ userId, role, messageId, db = prisma }) {
  // Admins can moderate (delete) any public message without joining the group.
  // Regular users must still be active members of the public conversation.
  let conversationId;
  if (isAdmin(role)) {
    const conversation = await ensurePublicConversation(db);
    conversationId = conversation.id;
  } else {
    ({ conversationId } = await getPublicChatAccess({ db, userId }));
  }
  if (!messageId) {
    throw new AppError(400, 'INVALID_MESSAGE_ID', 'شناسه پیام معتبر نیست');
  }
  const message = await db.conversationMessage.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true, senderId: true, deletedAt: true },
  });
  if (!message) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'پیام موردنظر پیدا نشد');
  if (message.deletedAt) throw new AppError(409, 'MESSAGE_ALREADY_DELETED', 'این پیام قبلاً حذف شده است');
  if (message.senderId !== userId && !isAdmin(role)) {
    throw new AppError(403, 'MESSAGE_DELETE_FORBIDDEN', 'شما اجازه حذف این پیام را ندارید');
  }

  const updated = await db.conversationMessage.update({
    where: { id: message.id },
    data: { deletedAt: new Date() },
    select: CHAT_MESSAGE_SELECT,
  });
  const formatted = formatChatMessage(updated);
  await publishRoomSafe(publicRoom(conversationId), 'chat.message.deleted', {
    scope: 'public',
    conversationId,
    message: formatted,
  });
  return formatted;
}

function assertAdmin(role) {
  if (!isAdmin(role)) {
    throw new AppError(403, 'FORBIDDEN', 'مدیریت اعضای گفت‌وگوی عمومی فقط برای مدیر یا مدیر ارشد مجاز است');
  }
}

export async function listPublicMembers({ actorRole, search, status, db = prisma }) {
  assertAdmin(actorRole);
  const conversation = await ensurePublicConversation(db);
  const where = { conversationId: conversation.id };
  if (status && ['ACTIVE', 'LEFT', 'DISABLED'].includes(status)) where.status = status;
  if (search && String(search).trim()) {
    const term = String(search).trim();
    where.user = {
      is: {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          { phoneNumber: { contains: term, mode: 'insensitive' } },
          { chatAlias: { contains: term, mode: 'insensitive' } },
        ],
      },
    };
  }
  const members = await db.conversationMember.findMany({
    where,
    orderBy: { joinedAt: 'asc' },
    take: 500,
    select: {
      id: true,
      userId: true,
      status: true,
      joinedAt: true,
      leftAt: true,
      user: {
        select: { id: true, name: true, email: true, phoneNumber: true, avatarUrl: true, jobRole: true, chatAlias: true },
      },
    },
  });
  return { conversationId: conversation.id, title: conversation.title, items: members };
}

async function findMember(db, conversationId, userId) {
  return db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    select: { id: true, status: true },
  });
}

export async function addPublicMember({ actorRole, userId, email, phoneNumber, db = prisma }) {
  assertAdmin(actorRole);
  const conversation = await ensurePublicConversation(db);
  const identifier = String(userId || email || phoneNumber || '').trim();
  if (!identifier) {
    throw new AppError(400, 'USER_REQUIRED', 'شناسه، ایمیل یا شماره تلفن کاربر را وارد کنید');
  }

  let target = null;
  if (userId) {
    target = await db.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } });
  } else if (email) {
    target = await db.user.findFirst({
      where: { email: { equals: String(email).trim(), mode: 'insensitive' } },
      select: { id: true, isActive: true },
    });
  } else if (phoneNumber) {
    target = await db.user.findFirst({
      where: { phoneNumber: String(phoneNumber).trim() },
      select: { id: true, isActive: true },
    });
  }

  if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'کاربر موردنظر پیدا نشد');
  if (!target.isActive) throw new AppError(400, 'USER_INACTIVE', 'حساب کاربری این فرد غیرفعال است');

  const now = new Date();
  const saved = await db.conversationMember.upsert({
    where: { conversationId_userId: { conversationId: conversation.id, userId: target.id } },
    create: { conversationId: conversation.id, userId: target.id, status: 'ACTIVE', joinedAt: now },
    update: { status: 'ACTIVE', joinedAt: now, leftAt: null },
    select: { id: true, conversationId: true, userId: true, status: true, joinedAt: true },
  });
  await publishRoomSafe(publicRoom(conversation.id), 'chat.member.updated', {
    conversationId: conversation.id,
    userId: target.id,
    status: 'ACTIVE',
  });
  return saved;
}

export async function setPublicMemberStatus({ actorRole, userId, status, db = prisma }) {
  assertAdmin(actorRole);
  if (!['ACTIVE', 'LEFT', 'DISABLED'].includes(status)) {
    throw new AppError(400, 'INVALID_MEMBER_STATUS', 'وضعیت عضویت معتبر نیست');
  }
  const conversation = await ensurePublicConversation(db);
  const existing = await findMember(db, conversation.id, userId);
  if (!existing) {
    throw new AppError(404, 'PUBLIC_CHAT_MEMBER_NOT_FOUND', 'این کاربر عضو گفت‌وگوی عمومی نیست');
  }
  const updated = await db.conversationMember.update({
    where: { id: existing.id },
    data: {
      status,
      leftAt: status === 'ACTIVE' ? null : new Date(),
      joinedAt: status === 'ACTIVE' ? new Date() : undefined,
    },
    select: { id: true, conversationId: true, userId: true, status: true, joinedAt: true, leftAt: true },
  });
  if (status !== 'ACTIVE') {
    await removeUserFromRoomSafe(userId, publicRoom(conversation.id));
  }
  await publishRoomSafe(publicRoom(conversation.id), 'chat.member.updated', {
    conversationId: conversation.id,
    userId,
    status,
  });
  return updated;
}

function normalizePublicChatToggleArgs(args) {
  if (typeof args[0] === 'string') {
    return { actorRole: args[0], closed: args[1], db: args[2] };
  }
  const source = args[0] && typeof args[0] === 'object' ? args[0] : {};
  return {
    actorRole: source.actorRole ?? source.role ?? source.actor?.role ?? source.user?.role,
    actorUserId: source.actorUserId ?? source.userId ?? source.actor?.userId ?? source.user?.id,
    closed: source.closed ?? source.isClosed,
    enabled: source.enabled,
    isOpen: source.isOpen,
    status: source.status,
    db: source.db,
  };
}

async function resolvePublicChatClosed(input) {
  const db = input.db || prisma;
  if (typeof input.closed === 'boolean') return input.closed;
  if (typeof input.isClosed === 'boolean') return input.isClosed;
  if (typeof input.enabled === 'boolean') return !input.enabled;
  if (typeof input.isOpen === 'boolean') return !input.isOpen;
  if (typeof input.status === 'string') {
    const normalized = String(input.status).toUpperCase();
    if (['CLOSED', 'DISABLED', 'INACTIVE', 'OFF'].includes(normalized)) return true;
    if (['OPEN', 'ENABLED', 'ACTIVE', 'ON'].includes(normalized)) return false;
  }
  const conversation = await ensurePublicConversation(db);
  return !Boolean(conversation.isClosed);
}

export async function setPublicChatClosed(...args) {
  const input = normalizePublicChatToggleArgs(args);
  assertAdmin(input.actorRole);
  const db = input.db || prisma;
  const closed = await resolvePublicChatClosed(input);
  const conversation = await ensurePublicConversation(db);
  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: {
      isClosed: Boolean(closed),
      closedById: closed ? (input.actorUserId ?? null) : null,
      closedAt: closed ? new Date() : null,
    },
    select: { id: true, isClosed: true, closedAt: true, closedById: true },
  });
  if (closed) {
    const activeMembers = await db.conversationMember.findMany({
      where: { conversationId: conversation.id, status: 'ACTIVE' },
      select: { userId: true },
    });
    for (const member of activeMembers) {
      await removeUserFromRoomSafe(member.userId, publicRoom(conversation.id));
    }
  }
  await publishRoomSafe(publicRoom(conversation.id), 'chat.conversation.updated', {
    scope: 'public',
    conversationId: conversation.id,
    isClosed: updated.isClosed,
    closedAt: updated.closedAt,
  });
  return {
    conversationId: conversation.id,
    isClosed: Boolean(updated.isClosed),
    closedAt: updated.closedAt,
    closedById: updated.closedById,
  };
}

export async function closePublicChat(...args) {
  const input = normalizePublicChatToggleArgs(args);
  return setPublicChatClosed({ ...input, closed: true });
}

export async function openPublicChat(...args) {
  const input = normalizePublicChatToggleArgs(args);
  return setPublicChatClosed({ ...input, closed: false });
}

export async function togglePublicChat(...args) {
  const input = normalizePublicChatToggleArgs(args);
  return setPublicChatClosed(input);
}

export async function setPublicChatStatus(...args) {
  const input = normalizePublicChatToggleArgs(args);
  return setPublicChatClosed(input);
}

export async function setPublicChatEnabled(...args) {
  const input = normalizePublicChatToggleArgs(args);
  if (typeof input.enabled === 'boolean') {
    return setPublicChatClosed({ ...input, closed: !input.enabled });
  }
  return setPublicChatClosed(input);
}

export async function updatePublicChatStatus(...args) {
  const input = normalizePublicChatToggleArgs(args);
  return setPublicChatClosed(input);
}
