import { z } from 'zod';

/**
 * اعتبارسنجی فرم «ارسال پیام ایمنی» در سرور.
 * همان محدودیت‌های سمت اپلیکیشن (safetyText.ts) اینجا هم اعمال می‌شود.
 */
export const baleSafetyMessageSchema = z
  .object({
    authorName: z.string().trim().max(50, 'نام نباید بیش از ۵۰ نویسه باشد').optional(),
    location: z.string().trim().max(50, 'محل نباید بیش از ۵۰ نویسه باشد').optional(),
    text: z
      .string()
      .trim()
      .min(1, 'متن پیام ایمنی الزامی است')
      .max(500, 'متن پیام نباید بیش از ۵۰۰ نویسه باشد'),
  })
  .strict();
