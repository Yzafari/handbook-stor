import { z } from 'zod';
import { PROVINCE_VALUES } from '../config/provinces.js';
import { JOB_ROLE_VALUES } from '../config/job-roles.js';

const emptyToUndefined = (value) => (value === '' || value === null || value === undefined ? undefined : value);

const internalLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\u0000-\u001f\s]/.test(value), {
    message: 'لینک مقصد باید یک مسیر داخلی معتبر با / شروع شود',
  });

export const audienceSchema = z.object({
  mode: z.enum(['FILTER', 'USERS']).default('FILTER'),
  provinces: z.array(z.enum(PROVINCE_VALUES)).max(31).optional().default([]),
  jobRoles: z.array(z.enum(JOB_ROLE_VALUES)).max(20).optional().default([]),
  excludeProvinces: z.array(z.enum(PROVINCE_VALUES)).max(31).optional().default([]),
  excludeJobRoles: z.array(z.enum(JOB_ROLE_VALUES)).max(20).optional().default([]),
  userIds: z.array(z.string().trim().min(1).max(128)).max(1000).optional().default([]),
}).superRefine((value, ctx) => {
  if (value.mode === 'USERS' && value.userIds.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['userIds'], message: 'برای هدف‌گیری کاربران مشخص، حداقل یک شناسه کاربر لازم است' });
  }
  if (value.mode === 'FILTER' && value.userIds.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['userIds'], message: 'در حالت فیلتر، فهرست شناسه کاربران نباید ارسال شود' });
  }
});

export const createNotificationCampaignSchema = z.object({
  title: z.string().trim().min(1, 'عنوان اعلان الزامی است').max(120),
  body: z.string().trim().min(1, 'متن اعلان الزامی است').max(1000),
  type: z.string().trim().min(1).max(40).optional().default('GENERAL'),
  priority: z.enum(['NORMAL', 'IMPORTANT', 'WARNING', 'CRITICAL']).optional().default('NORMAL'),
  link: z.preprocess(emptyToUndefined, internalLinkSchema.nullable().optional()),
  expiresAt: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  audience: audienceSchema,
});

export const updateNotificationCampaignSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(1000).optional(),
  type: z.string().trim().min(1).max(40).optional(),
  priority: z.enum(['NORMAL', 'IMPORTANT', 'WARNING', 'CRITICAL']).optional(),
  link: z.preprocess(emptyToUndefined, internalLinkSchema.nullable().optional()),
  expiresAt: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  audience: audienceSchema.optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'هیچ فیلدی برای به‌روزرسانی ارسال نشده است' });

export const scheduleNotificationCampaignSchema = z.object({
  scheduledAt: z.coerce.date({ invalid_type_error: 'زمان‌بندی معتبر نیست' }),
});

export const listNotificationCampaignsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.preprocess(emptyToUndefined, z.enum(['DRAFT', 'SCHEDULED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELED']).optional()),
});

export const listNotificationDeliveriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sendStatus: z.preprocess(emptyToUndefined, z.enum(['PENDING', 'ACCEPTED', 'FAILED', 'SKIPPED']).optional()),
});

export const notificationScopeBodySchema = z.object({
  provinces: z.array(z.enum(PROVINCE_VALUES)).max(31),
});
