import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { chatMessageLimiter, chatUploadLimiter } from '../../middlewares/rateLimit.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { created, AppError } from '../../utils/response.util.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import * as controller from './chat.controller.js';
import { uploadChatAttachment, saveChatAttachment } from './chat.upload.js';
import { CHAT_MESSAGE_TYPES } from './chat.shared.js';

const router = Router();

const attachmentSchema = z.object({
  url: z.string().trim().min(1).max(500),
  name: z.string().trim().max(255).optional(),
  mimeType: z.string().trim().max(120).optional(),
  size: z.coerce.number().int().positive().max(2 * 1024 * 1024),
  width: z.coerce.number().int().positive().optional(),
  height: z.coerce.number().int().positive().optional(),
});

const messageBodySchema = z.object({
  content: z.string().trim().max(10000).optional().nullable(),
  type: z.enum(CHAT_MESSAGE_TYPES).optional(),
  topic: z.string().trim().max(64).optional().nullable(),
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

const editBodySchema = z.object({
  content: z.string().trim().min(1).max(10000),
});

const listQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const messageParamsSchema = z.object({
  messageId: z.string().trim().min(1).max(128),
});

const memberParamsSchema = z.object({
  userId: z.string().trim().min(1).max(128),
});

const memberListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'LEFT', 'DISABLED']).optional(),
});

const addMemberBodySchema = z
  .object({
    userId: z.string().trim().min(1).optional(),
    email: z.string().trim().email().optional(),
    phoneNumber: z.string().trim().min(3).max(30).optional(),
  })
  .refine((data) => {
    const count = [data.userId, data.email, data.phoneNumber].filter(Boolean).length;
    return count === 1;
  }, 'برای افزودن عضو فقط یک شناسه، ایمیل یا شماره تلفن وارد کنید');

const memberStatusBodySchema = z.object({
  status: z.enum(['ACTIVE', 'LEFT', 'DISABLED']),
});

const publicChatStatusBodySchema = z
  .object({
    closed: z.boolean().optional(),
    enabled: z.boolean().optional(),
    isOpen: z.boolean().optional(),
    isClosed: z.boolean().optional(),
    status: z.enum(['OPEN', 'CLOSED', 'ENABLED', 'DISABLED', 'ACTIVE', 'INACTIVE', 'ON', 'OFF']).optional(),
  })
  .optional();

router.use(authenticate);

router.post(
  '/uploads',
  chatUploadLimiter,
  uploadChatAttachment,
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
    const attachment = await saveChatAttachment(req.file);
    return created(res, attachment, 'فایل با موفقیت بارگذاری شد');
  })
);

router.get('/public', controller.getPublic);
router.post('/public/join', controller.joinPublic);
router.post('/public/leave', controller.leavePublic);
router.get('/public/participants', controller.listPublicParticipants);

router.get(
  '/public/messages',
  validate({ query: listQuerySchema }),
  controller.listPublicMessages
);
router.post(
  '/public/messages',
  chatMessageLimiter,
  validate({ body: messageBodySchema }),
  controller.sendPublicMessage
);
router.patch(
  '/public/messages/:messageId',
  chatMessageLimiter,
  validate({ params: messageParamsSchema, body: editBodySchema }),
  controller.editPublicMessage
);
router.delete(
  '/public/messages/:messageId',
  chatMessageLimiter,
  validate({ params: messageParamsSchema }),
  controller.deletePublicMessage
);

// Admin member management of the public group. Role is checked in the service.
router.get(
  '/public/members',
  validate({ query: memberListQuerySchema }),
  controller.listPublicMembers
);
router.post(
  '/public/members',
  validate({ body: addMemberBodySchema }),
  controller.addPublicMember
);
router.post(
  '/public/members/:userId/status',
  validate({ params: memberParamsSchema, body: memberStatusBodySchema }),
  controller.updatePublicMemberStatus
);

router.post('/public/close', controller.closePublic);
router.post('/public/open', controller.openPublic);
router.patch(
  '/public/status',
  validate({ body: publicChatStatusBodySchema }),
  controller.updatePublicChatStatus
);

export default router;
