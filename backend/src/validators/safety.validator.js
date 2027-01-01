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

export const userSafetyMessageSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'متن پیام ایمنی الزامی است')
      .max(500, 'متن پیام نباید بیش از ۵۰۰ نویسه باشد'),
    recordNo: z.string().trim().max(100, 'شماره رکورد بیش از حد طولانی است').optional(),
    location: z.string().trim().max(255, 'محل نباید بیش از ۲۵۵ نویسه باشد').optional(),
    videoUrl: z.string().trim().max(2000, 'نشانی ویدیو بیش از حد طولانی است').optional(),
  })
  .strict();

export const safetyVideoLikeSchema = z
  .object({
    liked: z.boolean(),
  })
  .strict();

export const safetyVideoCommentSchema = z
  .object({
    authorName: z.string().trim().max(50, 'نام نباید بیش از ۵۰ نویسه باشد').optional(),
    text: z.string().trim().min(1, 'متن دیدگاه الزامی است').max(500, 'متن دیدگاه نباید بیش از ۵۰۰ نویسه باشد'),
  })
  .strict();
