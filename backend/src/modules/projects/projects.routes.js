import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { chatMessageLimiter } from '../../middlewares/rateLimit.middleware.js';
import { requireFeature } from '../../middlewares/feature-access.middleware.js';
import { FEATURES } from '../../config/plan-features.js';
import { validate } from '../../middlewares/validation.middleware.js';
import * as controller from './projects.controller.js';
import { requireProjectPermission } from './access.js';
import { PROJECT_ROLE_KEYS } from './projects.service.js';
import { CHAT_MESSAGE_TYPES, CHAT_TOPIC_KEYS } from '../chat/chat.shared.js';

const router = Router();

const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'نام پروژه باید حداقل ۲ کاراکتر باشد').max(180),
  description: z.string().trim().max(5000).optional().nullable(),
  type: z.string().trim().min(2, 'نوع پروژه معتبر نیست').max(80),

  startDate: z.coerce.date().optional().nullable(),
  expectedEndDate: z.coerce.date().optional().nullable(),

  organizationName: z.string().trim().max(180).optional().nullable(),
  employerName: z.string().trim().max(180).optional().nullable(),
  contractorName: z.string().trim().max(180).optional().nullable(),

  projectManagerUserId: z.string().trim().min(1).optional().nullable(),
  employerUserId: z.string().trim().min(1).optional().nullable(),
  supervisorUserId: z.string().trim().min(1).optional().nullable(),
  contractorUserId: z.string().trim().min(1).optional().nullable(),
  technicalLeadUserId: z.string().trim().min(1).optional().nullable(),

  province: z.string().trim().max(100).optional().nullable(),
  county: z.string().trim().max(100).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),

  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
}).superRefine((data, ctx) => {
  if (
    data.startDate &&
    data.expectedEndDate &&
    data.expectedEndDate < data.startDate
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['expectedEndDate'],
      message: 'تاریخ پایان مورد انتظار نمی‌تواند قبل از تاریخ شروع باشد',
    });
  }

  if (
    (data.latitude == null) !==
    (data.longitude == null)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['latitude'],
      message: 'برای ثبت موقعیت، طول و عرض جغرافیایی باید هم‌زمان ارسال شوند',
    });
  }
});

const listQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

const conversationMessageParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
  messageId: z.string().trim().min(1).max(128),
});

const attachmentSchema = z.object({
  url: z.string().trim().min(1).max(500),
  name: z.string().trim().max(255).optional(),
  mimeType: z.string().trim().max(120).optional(),
  size: z.coerce.number().int().positive().max(2 * 1024 * 1024),
  width: z.coerce.number().int().positive().optional(),
  height: z.coerce.number().int().positive().optional(),
});

const sendConversationMessageSchema = z.object({
  content: z.string().trim().max(10000, 'متن پیام نمی‌تواند بیشتر از ۱۰۰۰۰ کاراکتر باشد').optional().nullable(),
  type: z.enum(CHAT_MESSAGE_TYPES).optional(),
  topic: z.enum(CHAT_TOPIC_KEYS).optional().nullable(),
  attachments: z.union([attachmentSchema, z.array(attachmentSchema).max(3)]).optional().nullable(),
  metadata: z
    .object({
      url: z.string().trim().max(2000).optional().nullable(),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      address: z.string().trim().max(500).optional().nullable(),
      label: z.string().trim().max(200).optional().nullable(),
    })
    .optional()
    .nullable(),
  mentionedUserIds: z.array(z.string().trim().min(1)).max(50).optional(),
});

const editConversationMessageSchema = z.object({
  content: z.string()
    .trim()
    .min(1, 'متن پیام نمی‌تواند خالی باشد')
    .max(10000, 'متن پیام نمی‌تواند بیشتر از ۱۰۰۰۰ کاراکتر باشد'),
});

const conversationMessagesQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const addMemberSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  email: z.string().trim().email('آدرس ایمیل معتبر نیست').optional(),
  roleKey: z.enum(PROJECT_ROLE_KEYS),
}).superRefine((data, ctx) => {
  const hasUserId = Boolean(data.userId);
  const hasEmail = Boolean(data.email);

  if (hasUserId === hasEmail) {
    ctx.addIssue({
      code: 'custom',
      path: ['userId'],
      message: 'برای افزودن همکار باید فقط شناسه کاربری یا ایمیل را وارد کنید',
    });
  }
});

router.use(authenticate);
router.use(requireFeature(FEATURES.PROJECTS));

router.post(
  '/',
  validate({ body: createProjectSchema }),
  controller.create
);

router.get(
  '/',
  validate({ query: listQuerySchema }),
  controller.list
);

router.get(
  '/:id',
  validate({ params: idParamsSchema }),
  requireProjectPermission('project:read'),
  controller.detail
);

router.post(
  '/:id/members',
  validate({
    params: idParamsSchema,
    body: addMemberSchema,
  }),
  requireProjectPermission('project:manage_members'),
  controller.addMember
);

router.get(
  '/:id/members',
  validate({ params: idParamsSchema }),
  requireProjectPermission('project:read'),
  controller.listMembers
);

router.delete(
  '/:id/members/:userId',
  validate({
    params: z.object({
      id: z.string().trim().min(1).max(128),
      userId: z.string().trim().min(1).max(128),
    }),
  }),
  requireProjectPermission('project:manage_members'),
  controller.removeMember
);

router.post(
  '/:id/conversation/close',
  validate({ params: idParamsSchema }),
  requireProjectPermission('project:manage_members'),
  controller.closeConversation
);

router.post(
  '/:id/conversation/open',
  validate({ params: idParamsSchema }),
  requireProjectPermission('project:manage_members'),
  controller.openConversation
);

router.post(
  '/:id/conversation/leave',
  validate({ params: idParamsSchema }),
  requireProjectPermission('project:read'),
  controller.leaveConversation
);

router.post(
  '/:id/conversation/rejoin',
  validate({ params: idParamsSchema }),
  requireProjectPermission('conversation:read'),
  controller.rejoinConversation
);

// دریافت وضعیت عضویت گفت‌وگو
router.get(
  '/:id/conversation/membership',
  validate({ params: idParamsSchema }),
  requireProjectPermission('conversation:read'),
  controller.getConversationMembership
);

router.post(
  '/:id/conversation/messages',
  chatMessageLimiter,
  validate({
    params: idParamsSchema,
    body: sendConversationMessageSchema,
  }),
  requireProjectPermission('conversation:write'),
  controller.sendConversationMessage
);

router.get(
  '/:id/conversation/messages',
  validate({
    params: idParamsSchema,
    query: conversationMessagesQuerySchema,
  }),
  requireProjectPermission('conversation:read'),
  controller.listConversationMessages
);

// ویرایش پیام گفت‌وگو (مطابق با داکیومنت عکس)
router.patch(
  '/:id/conversation/messages/:messageId',
  chatMessageLimiter,
  validate({
    params: conversationMessageParamsSchema,
    body: editConversationMessageSchema,
  }),
  requireProjectPermission('conversation:write'),
  controller.editConversationMessage
);

// حذف منطقی پیام گفت‌وگو (مطابق با داکیومنت عکس)
router.delete(
  '/:id/conversation/messages/:messageId',
  chatMessageLimiter,
  validate({
    params: conversationMessageParamsSchema,
  }),
  requireProjectPermission('conversation:write'),
  controller.deleteConversationMessage
);

export default router;
