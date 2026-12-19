import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created, AppError } from '../../utils/response.util.js';
import * as service from './projects.service.js';

// Roles a MANAGER is allowed to assign when adding a member (seeded roles only).
const { MANAGER_ASSIGNABLE_ROLES } = service;

export const create = asyncHandler(async (req, res) => {
  const project = await service.createProject({
    data: req.body,
    userId: req.user.id,
  });

  return created(
    res,
    project,
    'پروژه با موفقیت ایجاد شد'
  );
});

export const list = asyncHandler(async (req, res) => {
  const result = await service.listProjects({
    userId: req.user.id,
    cursor: req.query.cursor,
    limit: Number(req.query.limit || 20),
  });

  return ok(
    res,
    result.items,
    undefined,
    {
      nextCursor: result.nextCursor,
      hasMore: result.hasMore,
    }
  );
});

export const detail = asyncHandler(async (req, res) => {
  const project = await service.getProjectDetail({
    projectId: req.params.id,
    userId: req.user.id,
  });

  return ok(res, project);
});

export const leaveConversation = asyncHandler(async (req, res) => {
  const result = await service.leaveProjectConversation({
    projectId: req.params.id,
    userId: req.user.id,
  });

  return ok(
    res,
    result,
    'با موفقیت از گفت‌وگوی پروژه خارج شدید. عضویت و دسترسی‌های شما در خود پروژه همچنان برقرار است.'
  );
});

export const rejoinConversation = asyncHandler(async (req, res) => {
  const result = await service.rejoinProjectConversation({
    projectId: req.params.id,
    userId: req.user.id,
  });

  return ok(
    res,
    result,
    result.alreadyActive
      ? 'شما از قبل عضو فعال گفت‌وگوی این پروژه هستید.'
      : 'با موفقیت دوباره به گفت‌وگوی پروژه پیوستید.'
  );
});

export const addMember = asyncHandler(async (req, res) => {
  if (
    req.projectAccess.roleKey === 'MANAGER' &&
    !MANAGER_ASSIGNABLE_ROLES.includes(req.body.roleKey)
  ) {
    throw new AppError(
      403,
      'FORBIDDEN_ROLE_ASSIGNMENT',
      'مدیر پروژه فقط می‌تواند ادمین، عضو یا بیننده اضافه کند'
    );
  }

  const member = await service.addProjectMember({
    projectId: req.params.id,
    userId: req.body.userId,
    email: req.body.email,
    roleKey: req.body.roleKey,
    actor: {
      userId: req.user.id,
      roleKey: req.projectAccess.roleKey,
      permissions: req.projectAccess.permissions,
    },
  });

  return created(
    res,
    member,
    'همکار با موفقیت به پروژه اضافه شد و عضویت او فعال است'
  );
});

export const listMembers = asyncHandler(async (req, res) => {
  const members = await service.listProjectMembers({
    projectId: req.params.id,
    userId: req.user.id,
  });

  return ok(
    res,
    members,
    'فهرست اعضای فعال پروژه با موفقیت دریافت شد'
  );
});

export const sendConversationMessage = asyncHandler(async (req, res) => {
  const message = await service.sendConversationMessage({
    projectId: req.params.id,
    userId: req.user.id,
    content: req.body.content,
    type: req.body.type,
    topic: req.body.topic,
    attachments: req.body.attachments,
    metadata: req.body.metadata,
    mentionedUserIds: req.body.mentionedUserIds,
  });

  return created(
    res,
    message,
    'پیام شما با موفقیت در گفت‌وگوی پروژه ثبت شد'
  );
});

export const listConversationMessages = asyncHandler(async (req, res) => {
  const result = await service.listConversationMessages({
    projectId: req.params.id,
    userId: req.user.id,
    cursor: req.query.cursor,
    limit: Number(req.query.limit || 20),
  });

  return ok(
    res,
    result.items,
    undefined,
    {
      nextCursor: result.nextCursor,
      hasMore: result.hasMore,
    }
  );
});

// دریافت وضعیت عضویت گفت‌وگو
export const getConversationMembership = asyncHandler(async (req, res) => {
  const membership = await service.getProjectConversationMembership({
    projectId: req.params.id,
    userId: req.user.id,
  });

  return ok(
    res,
    membership,
    'وضعیت عضویت در گفت‌وگوی پروژه با موفقیت دریافت شد'
  );
});

// ویرایش پیام گفت‌وگو (مطابق با داکیومنت عکس)
export const editConversationMessage = asyncHandler(async (req, res) => {
  const message = await service.editConversationMessage({
    projectId: req.params.id,
    userId: req.user.id,
    messageId: req.params.messageId,
    content: req.body.content,
  });

  return ok(
    res,
    message,
    'پیام شما با موفقیت ویرایش شد'
  );
});

// حذف منطقی پیام گفت‌وگو (مطابق با داکیومنت عکس)
export const deleteConversationMessage = asyncHandler(async (req, res) => {
  const access = req.projectAccess || {};
  const canModerate =
    access.roleKey === 'OWNER' ||
    access.roleKey === 'MANAGER' ||
    (access.permissions || []).includes('conversation:manage');
  const message = await service.deleteConversationMessage({
    projectId: req.params.id,
    userId: req.user.id,
    messageId: req.params.messageId,
    canModerate,
  });

  return ok(
    res,
    message,
    'پیام شما با موفقیت حذف شد'
  );
});

export const removeMember = asyncHandler(async (req, res) => {
  const result = await service.removeProjectMember({
    projectId: req.params.id,
    targetUserId: req.params.userId,
    actor: {
      userId: req.user.id,
      roleKey: req.projectAccess.roleKey,
      permissions: req.projectAccess.permissions,
    },
  });
  return ok(res, result, 'همکار از پروژه و گفت‌وگوی آن حذف شد');
});

export const closeConversation = asyncHandler(async (req, res) => {
  const result = await service.setProjectConversationClosed({
    projectId: req.params.id,
    actor: {
      userId: req.user.id,
      roleKey: req.projectAccess.roleKey,
      permissions: req.projectAccess.permissions,
    },
    closed: true,
  });
  return ok(
    res,
    result,
    'گفت‌وگوی پروژه بسته شد. از این پس فقط مدیر می‌تواند پیام ارسال کند.'
  );
});

export const openConversation = asyncHandler(async (req, res) => {
  const result = await service.setProjectConversationClosed({
    projectId: req.params.id,
    actor: {
      userId: req.user.id,
      roleKey: req.projectAccess.roleKey,
      permissions: req.projectAccess.permissions,
    },
    closed: false,
  });
  return ok(res, result, 'گفت‌وگوی پروژه باز شد و همه اعضا می‌توانند پیام ارسال کنند.');
});
