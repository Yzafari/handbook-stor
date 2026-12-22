import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import * as service from './chat.service.js';

export const getPublic = asyncHandler(async (req, res) => {
  const data = await service.getPublicChat({ userId: req.user.id });
  return ok(res, data);
});

export const joinPublic = asyncHandler(async (req, res) => {
  const data = await service.joinPublicChat({ userId: req.user.id });
  return ok(res, data, 'به گفت‌وگوی عمومی همکاران پیوستید');
});

export const leavePublic = asyncHandler(async (req, res) => {
  const data = await service.leavePublicChat({ userId: req.user.id });
  return ok(res, data, 'از گفت‌وگوی عمومی خارج شدید');
});

export const listPublicParticipants = asyncHandler(async (req, res) => {
  const items = await service.listPublicParticipants({ userId: req.user.id });
  return ok(res, items);
});

export const listPublicMessages = asyncHandler(async (req, res) => {
  const result = await service.listPublicMessages({
    userId: req.user.id,
    cursor: req.query.cursor,
    limit: Number(req.query.limit || 30),
  });
  return ok(res, result.items, undefined, {
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
  });
});

export const sendPublicMessage = asyncHandler(async (req, res) => {
  const message = await service.sendPublicMessage({
    userId: req.user.id,
    payload: req.body,
  });
  return created(res, message, 'پیام در گفت‌وگوی عمومی ثبت شد');
});

export const editPublicMessage = asyncHandler(async (req, res) => {
  const message = await service.editPublicMessage({
    userId: req.user.id,
    messageId: req.params.messageId,
    payload: req.body,
  });
  return ok(res, message, 'پیام ویرایش شد');
});

export const deletePublicMessage = asyncHandler(async (req, res) => {
  const message = await service.deletePublicMessage({
    userId: req.user.id,
    role: req.user.role,
    messageId: req.params.messageId,
  });
  return ok(res, message, 'پیام حذف شد');
});

export const listPublicMembers = asyncHandler(async (req, res) => {
  const result = await service.listPublicMembers({
    actorRole: req.user.role,
    search: req.query.search,
    status: req.query.status,
  });
  return ok(res, result.items, undefined, { conversationId: result.conversationId, title: result.title });
});

export const addPublicMember = asyncHandler(async (req, res) => {
  const member = await service.addPublicMember({
    actorRole: req.user.role,
    userId: req.body.userId,
    email: req.body.email,
    phoneNumber: req.body.phoneNumber,
  });
  return created(res, member, 'کاربر به گفت‌وگوی عمومی اضافه شد');
});

export const updatePublicMemberStatus = asyncHandler(async (req, res) => {
  const member = await service.setPublicMemberStatus({
    actorRole: req.user.role,
    userId: req.params.userId,
    status: req.body.status,
  });
  return ok(res, member, 'وضعیت عضویت کاربر به‌روزرسانی شد');
});

export const closePublic = asyncHandler(async (req, res) => {
  const data = await service.closePublicChat({
    actorRole: req.user.role,
    actorUserId: req.user.id,
  });
  return ok(res, data, 'گفت‌وگوی عمومی غیرفعال شد');
});

export const openPublic = asyncHandler(async (req, res) => {
  const data = await service.openPublicChat({
    actorRole: req.user.role,
    actorUserId: req.user.id,
  });
  return ok(res, data, 'گفت‌وگوی عمومی فعال شد');
});

export const updatePublicChatStatus = asyncHandler(async (req, res) => {
  const data = await service.setPublicChatClosed({
    actorRole: req.user.role,
    actorUserId: req.user.id,
    closed: req.body?.closed,
    enabled: req.body?.enabled,
    isOpen: req.body?.isOpen,
    isClosed: req.body?.isClosed,
    status: req.body?.status,
  });
  return ok(res, data, 'وضعیت گفت‌وگوی عمومی به‌روزرسانی شد');
});
