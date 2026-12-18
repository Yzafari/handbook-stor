import { z } from 'zod';
import { PROVINCE_VALUES } from '../config/provinces.js';

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[0-9]{7,15}$/).optional().or(z.literal('')),
  province: z.enum(PROVINCE_VALUES).optional(),
}).strict();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const notificationChangesQuerySchema = z.object({
  cursor: z.string().max(2048).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const batchReadNotificationsSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).max(200).optional(),
  all: z.boolean().optional(),
}).refine((data) => data.all === true || (Array.isArray(data.ids) && data.ids.length > 0), {
  message: 'شناسه اعلان یا گزینه خواندن همه الزامی است',
  path: ['ids'],
});

export const notificationReceiptsSchema = z.object({
  events: z.array(z.object({
    notificationId: z.coerce.number().int().positive(),
    type: z.enum(['APP_RECEIVED', 'OPENED']),
  })).min(1).max(100),
});
