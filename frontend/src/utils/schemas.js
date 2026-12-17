import { z } from 'zod';

const requiredString = (message) =>
  z.string({ error: message }).trim().min(1, message);

const emailSchema = z
  .string()
  .trim()
  .email('ایمیل معتبر نیست')
  .max(254, 'ایمیل بیش از حد طولانی است.')
  .transform((value) => value.toLowerCase())
  .optional()
  .or(z.literal('').transform(() => undefined));

const passwordSchema = z
  .string({ error: 'رمز عبور الزامی است' })
  .min(1, 'رمز عبور الزامی است')
  .min(8, 'رمز عبور باید حداقل ۸ کاراکتر باشد.')
  .regex(/[a-z]/, 'رمز عبور باید حداقل یک حرف کوچک انگلیسی داشته باشد.')
  .regex(/[A-Z]/, 'رمز عبور باید حداقل یک حرف بزرگ انگلیسی داشته باشد.')
  .regex(/[0-9]/, 'رمز عبور باید حداقل یک رقم داشته باشد.');

const phoneSchema = z
  .string()
  .trim()
  .max(20, 'شماره تلفن بیش از حد طولانی است.')
  .regex(/^[+\d۰-۹٠-٩\s()-]*$/, 'شماره تلفن معتبر نیست.')
  .optional()
  .or(z.literal(''));

const phoneNumberRegex = /^(\+98|0098|0)?9\d{9}$/;

function normalizeIdentifier(value) {
  return String(value ?? '')
    .trim()
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s-]+/g, '');
}

export const loginSchema = z.object({
  identifier: z
    .string({ error: 'ایمیل یا شماره موبایل الزامی است' })
    .trim()
    .min(1, 'ایمیل یا شماره موبایل الزامی است')
    .max(254, 'ایمیل یا شماره موبایل بیش از حد طولانی است.')
    .refine((value) => {
      const normalized = normalizeIdentifier(value);
      if (phoneNumberRegex.test(normalized)) return true;
      return z.string().email().safeParse(value).success;
    }, 'ایمیل یا شماره موبایل معتبر نیست'),
  password: z
    .string({ error: 'رمز عبور الزامی است' })
    .min(1, 'رمز عبور الزامی است')
});

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    fullName: requiredString('نام و نام خانوادگی الزامی است')
      .min(2, 'نام باید حداقل ۲ کاراکتر باشد.')
      .max(100, 'نام بیش از حد طولانی است.'),
    phone: z.string({ error: 'شماره موبایل الزامی است' }).trim().min(1, 'شماره موبایل الزامی است').max(20, 'شماره تلفن بیش از حد طولانی است.'),
    // The confirmation field is part of the form and must be validated here,
    // otherwise a mismatched confirmation is silently accepted.
    confirmPassword: z
      .string({ error: 'تکرار رمز عبور الزامی است' })
      .min(1, 'تکرار رمز عبور الزامی است')
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'تکرار رمز عبور با رمز عبور مطابقت ندارد',
    path: ['confirmPassword']
  });

export const profileSchema = z.object({
  fullName: requiredString('نام و نام خانوادگی الزامی است.')
    .min(2, 'نام باید حداقل ۲ کاراکتر باشد.')
    .max(100, 'نام بیش از حد طولانی است.'),
  phone: phoneSchema
});

// Password recovery without SMS.
export const forgotPasswordSchema = z.object({
  identifier: z
    .string({ error: 'ایمیل یا شماره موبایل الزامی است' })
    .trim()
    .min(1, 'ایمیل یا شماره موبایل الزامی است')
    .max(254, 'ایمیل یا شماره موبایل بیش از حد طولانی است.')
});

export const resetPasswordSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z
      .string({ error: 'تکرار رمز عبور الزامی است.' })
      .min(1, 'تکرار رمز عبور الزامی است.')
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'تکرار رمز عبور با رمز عبور جدید مطابقت ندارد.',
    path: ['confirmPassword']
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ error: 'رمز عبور فعلی الزامی است.' })
      .min(1, 'رمز عبور فعلی الزامی است.'),
    newPassword: passwordSchema,
    confirmPassword: z
      .string({ error: 'تکرار رمز عبور الزامی است.' })
      .min(1, 'تکرار رمز عبور الزامی است.')
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'رمز عبور جدید باید با رمز عبور فعلی متفاوت باشد.',
    path: ['newPassword']
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'تکرار رمز عبور با رمز عبور جدید مطابقت ندارد.',
    path: ['confirmPassword']
  });
