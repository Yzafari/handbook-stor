import { AppError } from '../../utils/response.util.js';

export const CHAT_TOPICS = Object.freeze({
  NETWORK_BASE_EQUIPMENT: 'پایه و تجهیزات شبکه',
  TRANSFORMER: 'ترانسفورماتور',
  FEEDER: 'فیدر',
  LINE_ROUTE: 'مسیر خط',
  TECHNICAL_CALCULATIONS: 'محاسبات فنی',
  REPORTS_DOCUMENTS: 'گزارش‌ها و اسناد پروژه',
});

export const CHAT_TOPIC_KEYS = Object.keys(CHAT_TOPICS);

export const CHAT_MESSAGE_TYPES = ['TEXT', 'IMAGE', 'FILE', 'LOCATION', 'LINK'];

export const MESSAGE_MAX_LENGTH = 10000;
export const ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;
export const ATTACHMENT_URL_PREFIX = '/uploads/chat/';

export const CHAT_SENDER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
  jobRole: true,
  chatAlias: true,
};

export const CHAT_MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  content: true,
  type: true,
  topic: true,
  attachments: true,
  mentions: true,
  metadata: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  sender: { select: CHAT_SENDER_SELECT },
};

export function formatChatMessage(message) {
  const deleted = Boolean(message.deletedAt);
  return {
    ...message,
    content: deleted ? null : message.content,
    attachments: deleted ? null : message.attachments ?? null,
    metadata: deleted ? null : message.metadata ?? null,
    mentions: deleted ? [] : message.mentions ?? [],
    isDeleted: deleted,
  };
}

const SAFE_ATTACHMENT_FIELDS = ['url', 'name', 'mimeType', 'size', 'width', 'height'];

export function normalizeAttachments(input) {
  if (input === undefined || input === null) return null;
  const list = Array.isArray(input) ? input : [input];
  if (list.length > 3) {
    throw new AppError(400, 'TOO_MANY_ATTACHMENTS', 'حداکثر سه فایل برای هر پیام مجاز است');
  }
  const normalized = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      throw new AppError(400, 'INVALID_ATTACHMENT', 'اطلاعات فایل پیوست معتبر نیست');
    }
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!url.startsWith(ATTACHMENT_URL_PREFIX) || url.includes('..') || /[\\\s]/.test(url)) {
      throw new AppError(400, 'INVALID_ATTACHMENT_URL', 'نشانی فایل پیوست معتبر نیست');
    }
    const size = Number(item.size);
    if (!Number.isFinite(size) || size <= 0 || size > ATTACHMENT_MAX_BYTES) {
      throw new AppError(400, 'ATTACHMENT_TOO_LARGE', 'حجم فایل پیوست نباید بیشتر از ۲ مگابایت باشد');
    }
    const clean = {};
    for (const field of SAFE_ATTACHMENT_FIELDS) {
      if (field === 'url') clean.url = url;
      else if (field === 'size') clean.size = size;
      else if (field === 'width' || field === 'height') {
        const value = Number(item[field]);
        if (Number.isFinite(value) && value > 0) clean[field] = Math.round(value);
      } else if (typeof item[field] === 'string') {
        clean[field] = item[field].trim().slice(0, 255);
      }
    }
    normalized.push(clean);
  }
  return normalized.length ? normalized : null;
}

function readCoordinate(value, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export function normalizeMetadata(input, type) {
  const metadata = {};
  if (input && typeof input === 'object') {
    const latitude = readCoordinate(input.latitude, -90, 90);
    const longitude = readCoordinate(input.longitude, -180, 180);
    // GPS is optional and stored only when both coordinates are supplied.
    if (latitude !== null && longitude !== null) {
      metadata.latitude = latitude;
      metadata.longitude = longitude;
    }
    if (typeof input.url === 'string' && input.url.trim()) {
      const url = input.url.trim().slice(0, 2000);
      if (!/^https?:\/\//i.test(url) && !/^\/\S+$/.test(url)) {
        throw new AppError(400, 'INVALID_LINK', 'لینک باید با http یا https شروع شود');
      }
      metadata.url = url;
    }
    if (typeof input.address === 'string' && input.address.trim()) {
      metadata.address = input.address.trim().slice(0, 500);
    }
    if (typeof input.label === 'string' && input.label.trim()) {
      metadata.label = input.label.trim().slice(0, 200);
    }
  }
  if (type === 'LINK' && !metadata.url) {
    throw new AppError(400, 'LINK_REQUIRED', 'برای پیام لینک، نشانی لینک الزامی است');
  }
  if (type === 'LOCATION' && (metadata.latitude == null || metadata.longitude == null)) {
    throw new AppError(400, 'LOCATION_REQUIRED', 'برای پیام موقعیت، مختصات جغرافیایی الزامی است');
  }
  return Object.keys(metadata).length ? metadata : null;
}

export function resolveMessageType({ requestedType, content, attachments, metadata }) {
  if (requestedType && !CHAT_MESSAGE_TYPES.includes(requestedType)) {
    throw new AppError(400, 'INVALID_MESSAGE_TYPE', 'نوع پیام معتبر نیست');
  }
  if (requestedType) return requestedType;
  if (metadata?.url) return 'LINK';
  if (metadata?.latitude != null && metadata?.longitude != null && !content && !attachments?.length) return 'LOCATION';
  if (attachments?.length) {
    const mime = String(attachments[0]?.mimeType || '');
    return mime.startsWith('image/') ? 'IMAGE' : 'FILE';
  }
  return 'TEXT';
}

export function validateMessagePayload({ content, type, attachments, metadata }) {
  const normalizedContent = String(content ?? '').trim();
  if (normalizedContent.length > MESSAGE_MAX_LENGTH) {
    throw new AppError(400, 'INVALID_MESSAGE_CONTENT', 'متن پیام بیش از حد طولانی است');
  }
  const normalizedAttachments = normalizeAttachments(attachments);
  const normalizedMetadata = normalizeMetadata(metadata, type);
  const resolvedType = resolveMessageType({
    requestedType: type,
    content: normalizedContent,
    attachments: normalizedAttachments,
    metadata: normalizedMetadata,
  });

  const hasBody =
    normalizedContent.length > 0 ||
    Boolean(normalizedAttachments?.length) ||
    resolvedType === 'LINK' ||
    resolvedType === 'LOCATION';

  if (!hasBody) {
    throw new AppError(400, 'INVALID_MESSAGE_CONTENT', 'متن پیام نمی‌تواند خالی باشد');
  }

  if (resolvedType === 'IMAGE' && !normalizedAttachments?.length) {
    throw new AppError(400, 'IMAGE_REQUIRED', 'برای پیام تصویر، فایل تصویر الزامی است');
  }
  if (resolvedType === 'FILE' && !normalizedAttachments?.length) {
    throw new AppError(400, 'FILE_REQUIRED', 'برای پیام فایل، فایل پیوست الزامی است');
  }

  return {
    content: normalizedContent || null,
    type: resolvedType,
    attachments: normalizedAttachments,
    metadata: normalizedMetadata,
  };
}

export function validateTopic(topic, { isProjectConversation }) {
  if (topic === undefined || topic === null || topic === '') return null;
  if (!isProjectConversation) {
    throw new AppError(400, 'TOPIC_NOT_ALLOWED', 'موضوع پیام فقط در گفت‌وگوی پروژه مجاز است');
  }
  if (!CHAT_TOPIC_KEYS.includes(topic)) {
    throw new AppError(400, 'INVALID_TOPIC', 'موضوع انتخاب‌شده معتبر نیست');
  }
  return topic;
}

/**
 * Resolves mentioned members. The client can pass explicit user ids chosen
 * from the mention list; any `@alias` tokens in the text are also matched.
 * Only active members of the conversation can be mentioned.
 */
export async function resolveMentions({ db, conversationId, content, mentionedUserIds }) {
  const members = await db.conversationMember.findMany({
    where: { conversationId, status: 'ACTIVE', user: { isActive: true } },
    select: {
      userId: true,
      user: { select: { name: true, chatAlias: true } },
    },
  });
  const memberIds = new Set(members.map((member) => member.userId));
  const result = new Set();

  if (Array.isArray(mentionedUserIds)) {
    for (const id of mentionedUserIds) {
      if (typeof id === 'string' && memberIds.has(id)) result.add(id);
    }
  }

  const tokens = String(content ?? '').match(/@([^\s@#]+)/g) || [];
  for (const rawToken of tokens) {
    const token = rawToken.slice(1).replace(/[.,!?:;،؛]+$/u, '').toLowerCase();
    if (!token) continue;
    for (const member of members) {
      const alias = String(member.user?.chatAlias || '').toLowerCase();
      const name = String(member.user?.name || '').toLowerCase();
      if ((alias && alias === token) || (name && name === token)) {
        result.add(member.userId);
      }
    }
  }

  return [...result];
}
