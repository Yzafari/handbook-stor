import { z } from 'zod';
import { JOB_ROLE_VALUES } from '../config/job-roles.js';
import { PROVINCE_VALUES } from '../config/provinces.js';
import { FEATURE_VALUES } from '../config/plan-features.js';

// Query strings arrive as strings, and clients often send `?status=` for an
// unset filter. Normalize blanks to undefined so `.optional()`/`.default()`
// behave as intended instead of failing coercion.
const emptyToUndefined = (value) =>
  value === '' || value === null || value === undefined ? undefined : value;

const booleanish = z.preprocess((value) => {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
}, z.boolean({ invalid_type_error: 'must be a boolean' }));

const roleEnum = z.enum(['ADMIN', 'SUPER_ADMIN', 'USER'], {
  errorMap: () => ({ message: 'role must be one of ADMIN, SUPER_ADMIN, USER' }),
});

const paymentStatusEnum = z.enum(['PENDING', 'SUCCESS', 'FAILED'], {
  errorMap: () => ({ message: 'status must be one of PENDING, SUCCESS, FAILED' }),
});

const sortOrderEnum = z.enum(['asc', 'desc'], {
  errorMap: () => ({ message: 'sortOrder must be asc or desc' }),
});

export const paginationQuerySchema = z.object({
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'page must be a number' })
      .int('page must be an integer')
      .min(1, 'page must be at least 1')
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'limit must be a number' })
      .int('limit must be an integer')
      .min(1, 'limit must be at least 1')
      .max(100, 'limit must be at most 100')
      .default(10)
  ),
  sortOrder: z.preprocess(emptyToUndefined, sortOrderEnum.default('desc')),
});

export const updateUserSchema = z.object({
  fullName: z
    .string({ invalid_type_error: 'fullName must be a string' })
    .trim()
    .min(2, 'fullName must be at least 2 characters')
    .max(120, 'fullName must be at most 120 characters')
    .optional(),
  email: z
    .string({ invalid_type_error: 'email must be a string' })
    .trim()
    .toLowerCase()
    .email('email must be a valid email address')
    .optional(),
  phone: z
    .string({ invalid_type_error: 'phone must be a string' })
    .trim()
    .regex(/^\+?[0-9]{7,15}$/, 'phone must be a valid phone number')
    .optional(),
  role: roleEnum.optional(),
  isActive: booleanish.optional(),
  jobRole: z.enum(JOB_ROLE_VALUES).optional(),
  province: z.enum(PROVINCE_VALUES).optional(),
});

export const listUsersQuery = paginationQuerySchema.extend({
  search: z.preprocess(
    emptyToUndefined,
    z
      .string({ invalid_type_error: 'search must be a string' })
      .trim()
      .max(120, 'search must be at most 120 characters')
      .optional()
  ),
  role: z.preprocess(emptyToUndefined, roleEnum.optional()),
  isActive: z.preprocess(emptyToUndefined, booleanish.optional()),
  sortBy: z.preprocess(
    emptyToUndefined,
    z
      .enum(['createdAt', 'name', 'email'], {
        errorMap: () => ({ message: 'sortBy must be one of createdAt, name, email' }),
      })
      .default('createdAt')
  ),
});

export const revenueQuerySchema = z
  .object({
    from: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
    to: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
    days: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(365).default(30)),
    groupBy: z.preprocess(
      emptyToUndefined,
      z
        .enum(['day', 'week', 'month'], {
          errorMap: () => ({ message: 'groupBy must be one of day, week, month' }),
        })
        .default('day')
    ),
    planId: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(128)
        .optional()
    ),
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: 'from must be before or equal to to',
    path: ['from'],
  });

export const paymentFilterSchema = paginationQuerySchema
  .extend({
    status: z.preprocess(emptyToUndefined, paymentStatusEnum.optional()),
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    userId: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(128)
        .optional()
    ),
    planId: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(128)
        .optional()
    ),
    from: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
    to: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
    minAmountToman: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ invalid_type_error: 'minAmountToman must be a number' })
        .int('minAmountToman must be an integer')
        .min(0, 'minAmountToman must be at least 0')
        .optional()
    ),
    maxAmountToman: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ invalid_type_error: 'maxAmountToman must be a number' })
        .int('maxAmountToman must be an integer')
        .min(0, 'maxAmountToman must be at least 0')
        .optional()
    ),
    sortBy: z.preprocess(
      emptyToUndefined,
      z
        .enum(['createdAt', 'amountToman', 'status'], {
          errorMap: () => ({ message: 'sortBy must be one of createdAt, amountToman, status' }),
        })
        .default('createdAt')
    ),
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: 'from must be before or equal to to',
    path: ['from'],
  })
  .refine(
    (data) =>
      data.minAmountToman === undefined ||
      data.maxAmountToman === undefined ||
      data.minAmountToman <= data.maxAmountToman,
    { message: 'minAmountToman must be less than or equal to maxAmountToman', path: ['minAmountToman'] }
  );
export const auditQuery = z.object({
  page: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(100).default(10)
  ),
  adminId: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128).optional()),
  userId: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128).optional()),
  action: z.preprocess(
    emptyToUndefined,
    z.string().optional()
  ),
});

const supportTicketStatusEnum = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
  z.enum(['OPEN', 'IN_PROGRESS', 'ANSWERED', 'RESOLVED', 'CLOSED'], {
    errorMap: () => ({ message: 'status must be one of OPEN, IN_PROGRESS, ANSWERED, RESOLVED, CLOSED' }),
  })
);

export const supportTicketQuery = paginationQuerySchema.extend({
  status: z.preprocess(emptyToUndefined, supportTicketStatusEnum.optional()),
  search: z.preprocess(
    emptyToUndefined,
    z.string({ invalid_type_error: 'search must be a string' }).trim().max(120).optional()
  ),
});

export const replyTicketSchema = z.object({
  reply: z
    .string({ required_error: 'reply is required', invalid_type_error: 'reply must be a string' })
    .trim()
    .min(1, 'reply must not be empty')
    .max(5000, 'reply must be at most 5000 characters'),
  status: z.preprocess(emptyToUndefined, supportTicketStatusEnum.optional()),
  attachmentUrl: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
  attachmentName: z.preprocess(emptyToUndefined, z.string().trim().max(255).optional()),
});

const safetyMessageStatusEnum = z.enum(['PENDING', 'APPROVED', 'REJECTED'], {
  errorMap: () => ({ message: 'status must be one of PENDING, APPROVED, REJECTED' }),
});

export const safetyMessageQuery = paginationQuerySchema.extend({
  status: z.preprocess(emptyToUndefined, safetyMessageStatusEnum.optional()),
  userId: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(128).optional()
  ),
  search: z.preprocess(
    emptyToUndefined,
    z.string({ invalid_type_error: 'search must be a string' }).trim().max(120).optional()
  ),
});

// PENDING is set only at creation; a review decision is one of the other two.
export const updateSafetyMessageStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED'], {
    required_error: 'status is required',
    errorMap: () => ({ message: 'status must be APPROVED or REJECTED' }),
  }),
  note: z
    .string({ invalid_type_error: 'note must be a string' })
    .trim()
    .max(1000, 'note must be at most 1000 characters')
    .optional(),
});

export const userActivityQuery = paginationQuerySchema
  .extend({
    action: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    from: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
    to: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: 'from must be before or equal to to',
    path: ['from'],
  });

export const createPlanSchema = z.object({
  name: z.string().min(2, 'name must be at least 2 characters'),
  description: z.string().optional(),
  price: z.number().int().positive('price must be a positive integer'),
  durationDays: z.number().int().positive('durationDays must be a positive integer'),
  features: z.array(z.enum(FEATURE_VALUES)).optional(),
  isActive: z.boolean().optional(),
});

export const updatePlanSchema = createPlanSchema.partial();

export const createUserSchema = z.object({
  fullName: z.string().min(2, 'fullName must be at least 2 characters'),
  email: z.string().email('email must be a valid email'),
  password: z.string().min(6, 'password must be at least 6 characters'),
  role: roleEnum.optional(),
});

const subscriptionCodeSchema = z
  .string({ invalid_type_error: 'subscriptionCode must be a string' })
  .trim()
  .regex(/^\d{9,20}$/, 'subscriptionCode must be 9 to 20 digits');

export const checkSubscriptionCodeQuery = z.object({
  code: subscriptionCodeSchema,
  excludeId: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128).optional()),
});

export const updateSubscriptionCodeBody = z.object({
  subscriptionCode: subscriptionCodeSchema,
});

export const giftSubscriptionBody = z.object({
  userId: z.string().trim().min(1).max(128),
  planId: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128).optional()),
  durationDays: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(3650).optional()),
});

const subscriptionStatusFilter = z.enum(['ACTIVE', 'EXPIRED', 'CANCELED', 'SUSPENDED', 'active', 'expired', 'canceled', 'suspended']);

export const listSubscriptionsQuery = paginationQuerySchema.extend({
  status: z.preprocess(emptyToUndefined, subscriptionStatusFilter.optional()),
  search: z.preprocess(
    emptyToUndefined,
    z.string({ invalid_type_error: 'search must be a string' }).trim().max(120).optional()
  ),
});

export const extendSubscriptionBody = z.object({
  durationDays: z.coerce.number().int().min(1).max(3650),
  planId: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128).optional()),
});

export const updateSubscriptionDatesBody = z
  .object({
    startDate: z.coerce.date().optional(),
    expiresAt: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .refine((data) => data.startDate !== undefined || data.expiresAt !== undefined || data.endDate !== undefined, {
    message: 'حداقل یکی از تاریخ شروع یا پایان الزامی است',
    path: ['expiresAt'],
  });

export const activatePaidSubscriptionBody = z.object({
  paymentId: z.string().trim().min(1).max(128),
});

export const subscriptionReasonBody = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const idParamSchema = z.object({
  id: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(128)),
});

export const userDevicesQuery = paginationQuerySchema.extend({
  status: z.preprocess(
    emptyToUndefined,
    z.enum(['all', 'active', 'revoked']).optional()
  ),
});

export const serviceCategoryCreateSchema = z.object({
  label: z.string().trim().min(1, 'نام تب الزامی است.').max(80, 'نام تب حداکثر ۸۰ کاراکتر است.'),
  key: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(60).regex(/^[a-z0-9][a-z0-9-_]*$/, 'کلید دسته‌بندی فقط می‌تواند شامل حروف انگلیسی کوچک، عدد، خط تیره و زیرخط باشد.').optional(),
  ),
  sortOrder: z.coerce.number().int().optional(),
});

export const serviceCategoryUpdateSchema = z.object({
  label: z.string().trim().min(1, 'نام تب الزامی است.').max(80, 'نام تب حداکثر ۸۰ کاراکتر است.').optional(),
  sortOrder: z.coerce.number().int().optional(),
});

export const loginAttemptsQuery = paginationQuerySchema.extend({
  identifier: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  action: z.preprocess(emptyToUndefined, z.string().trim().max(64).optional()),
  outcome: z.preprocess(emptyToUndefined, z.enum(['PENDING', 'SUCCESS', 'FAILED', 'REJECTED']).optional()),
  from: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
  to: z.preprocess(emptyToUndefined, z.coerce.date().optional()),
});

// Aliases matching the names imported by backend/src/routes/admin.routes.js.
export const updateUserBody = updateUserSchema;
export const revenueQuery = revenueQuerySchema;
export const listPaymentsQuery = paymentFilterSchema;

export default {
  paginationQuerySchema,
  listUsersQuery,
  updateUserSchema,
  updateUserBody,
  revenueQuerySchema,
  revenueQuery,
  paymentFilterSchema,
  listPaymentsQuery,
  auditQuery,
  supportTicketQuery,
  replyTicketSchema,
  safetyMessageQuery,
  updateSafetyMessageStatusSchema,
  userActivityQuery,
  createPlanSchema,
  updatePlanSchema,
  createUserSchema,
  idParamSchema,
  checkSubscriptionCodeQuery,
  updateSubscriptionCodeBody,
  giftSubscriptionBody,
  listSubscriptionsQuery,
  extendSubscriptionBody,
  updateSubscriptionDatesBody,
  activatePaidSubscriptionBody,
  subscriptionReasonBody,
  serviceCategoryCreateSchema,
  serviceCategoryUpdateSchema,
  loginAttemptsQuery,
};
