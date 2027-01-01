import { z } from 'zod';
import { PROVINCE_VALUES } from '../config/provinces.js';

const email = z
  .string({ invalid_type_error: 'ایمیل نامعتبر است' })
  .trim()
  .toLowerCase()
  .max(254, 'ایمیل بیش از حد طولانی است')
  .email('فرمت ایمیل معتبر نیست')
  .optional()
  .or(z.literal('').transform(() => undefined));

const strongPassword = z
  .string({ required_error: 'رمز عبور الزامی است', invalid_type_error: 'رمز عبور نامعتبر است' })
  .min(8, 'رمز عبور باید حداقل ۸ کاراکتر باشد')
  .max(72, 'رمز عبور نباید بیشتر از ۷۲ کاراکتر باشد')
  .regex(/[a-z]/, 'رمز عبور باید شامل حداقل یک حرف کوچک انگلیسی باشد')
  .regex(/[A-Z]/, 'رمز عبور باید شامل حداقل یک حرف بزرگ انگلیسی باشد')
  .regex(/\d/, 'رمز عبور باید شامل حداقل یک عدد باشد');

const fullName = z
  .string({ required_error: 'نام و نام خانوادگی الزامی است', invalid_type_error: 'نام نامعتبر است' })
  .trim()
  .min(2, 'نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد')
  .max(100, 'نام و نام خانوادگی نباید بیشتر از ۱۰۰ کاراکتر باشد');

const phone = z
  .string({ invalid_type_error: 'شماره تلفن نامعتبر است' })
  .trim()
  .regex(/^(\+98|0098|0)?9\d{9}$/, 'شماره موبایل معتبر نیست')
  .optional()
  .or(z.literal('').transform(() => undefined));

const securityQuestion = z.string().trim().min(3, 'سوال امنیتی باید حداقل ۳ کاراکتر باشد').max(200, 'سوال امنیتی بیش از حد طولانی است').optional();
const securityAnswer = z.string().trim().min(2, 'پاسخ سوال امنیتی باید حداقل ۲ کاراکتر باشد').max(200, 'پاسخ سوال امنیتی بیش از حد طولانی است').optional();

export const registerSchema = {
  body: z.object({
    email,
    password: strongPassword,
    fullName,
    phone,
    province: z.enum(PROVINCE_VALUES).optional(),
    securityQuestion,
    securityAnswer,
  }).refine((d) => Boolean(d.email || d.phone), {
    message: 'شماره موبایل یا ایمیل الزامی است',
    path: ['phone'],
  }),
};

export const loginSchema = {
  body: z.object({
    email,
    deviceId: z.string().trim().max(128).optional(),
    // Mobile callers ask for a refresh token in the body instead of a cookie.
    platform: z.enum(['WEB', 'MOBILE', 'web', 'mobile']).optional(),
    password: z
      .string({ required_error: 'رمز عبور الزامی است', invalid_type_error: 'رمز عبور نامعتبر است' })
      .min(1, 'رمز عبور الزامی است')
      .max(72, 'رمز عبور نباید بیشتر از ۷۲ کاراکتر باشد'),
  }),
};

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z
      .string({ required_error: 'رمز عبور فعلی الزامی است', invalid_type_error: 'رمز عبور فعلی نامعتبر است' })
      .min(1, 'رمز عبور فعلی الزامی است')
      .max(72, 'رمز عبور نباید بیشتر از ۷۲ کاراکتر باشد'),
    newPassword: strongPassword,
  }),
};
export const refreshTokenSchema = z.object({
  refreshToken: z.string().regex(/^[a-f0-9]{64}$/i),
  deviceId: z.string().trim().max(128).optional(),
});

// Password recovery without SMS: the identifier may be an email or a phone
// number. The answer is always the same, so it never reveals which exists.
export const forgotPasswordSchema = {
  body: z.object({
    identifier: z
      .string({ required_error: 'ایمیل یا شماره موبایل الزامی است', invalid_type_error: 'شناسه نامعتبر است' })
      .trim()
      .min(1, 'ایمیل یا شماره موبایل الزامی است')
      .max(254, 'شناسه بیش از حد طولانی است'),
  }),
};

export const resetPasswordSchema = {
  body: z.object({
    token: z
      .string({ required_error: 'توکن بازیابی الزامی است', invalid_type_error: 'توکن بازیابی نامعتبر است' })
      .min(10, 'لینک بازیابی نامعتبر است')
      .max(4096, 'لینک بازیابی نامعتبر است'),
    newPassword: strongPassword,
  }),
};

// Mobile accounts sign in with a phone number. The password is chosen freely by
// the user, so only a minimum length is enforced.
const phoneNumber = z
  .string({ required_error: 'شماره موبایل الزامی است', invalid_type_error: 'شماره موبایل نامعتبر است' })
  .trim()
  .regex(/^(\+98|0098|0)?9\d{9}$/, 'شماره موبایل معتبر نیست');

const phonePassword = z
  .string({ required_error: 'رمز عبور الزامی است', invalid_type_error: 'رمز عبور نامعتبر است' })
  .min(4, 'رمز عبور باید حداقل ۴ کاراکتر باشد')
  .max(72, 'رمز عبور نباید بیشتر از ۷۲ کاراکتر باشد');

export const phoneAuthSchema = {
  body: z
    .object({
      phoneNumber,
      password: phonePassword,
      fullName: z.string().trim().min(2, 'نام باید حداقل ۲ کاراکتر باشد').max(100).optional(),
      province: z.enum(PROVINCE_VALUES).optional(),
      jobRole: z.string().trim().max(50).optional(),
      email: z.string().trim().toLowerCase().max(254).email('فرمت ایمیل معتبر نیست').optional().or(z.literal('').transform(() => undefined)),
      // auto: sign in or create the account; login: only existing accounts;
      // register: only new accounts.
      mode: z.enum(['auto', 'login', 'register']).optional(),
      // Stable client device identifier, stored with the session for admins.
      deviceId: z.string().trim().max(128).optional(),
      // User-defined security question and answer (answer is hashed on server).
      securityQuestion,
      securityAnswer,
    })
    .strict(),
};
