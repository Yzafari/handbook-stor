/**
 * مدل‌های دادهٔ بخش ایمنی (ویدیو، دیدگاه و پیام همکاران). Pure module.
 *
 * نام SafetyMessage در این فایل یعنی «پیام ارسالی همکاران». تایپ هم‌نام در
 * safetyMessages.ts متعلق به کاتالوگ پیام‌های ایمنی است و از آن جداست.
 */

export type SafetyComment = {
  id: string;
  videoId: string;
  authorName?: string;
  text: string;
  /** زمان ثبت به‌صورت ISO 8601. */
  createdAt: string;
};

export type SafetyVideo = {
  /** شناسهٔ ویدیو؛ برای ویدیوهای آپارات همان uid است. */
  id: string;
  title: string;
  /** تاریخ نمایشی، مثلاً ۱۴۰۴/۰۹/۰۱. */
  date?: string;
  /** لینک مستقیم فایل ویدیو (mp4/webm). */
  videoUrl?: string;
  /** عکس کاور. */
  poster?: string;
  /** مدت ویدیو به ثانیه. */
  duration?: number;
  likes: number;
  likedByMe?: boolean;
  comments: SafetyComment[];
};

/** پیام ایمنی که یک همکار برای سایر نقاط کشور می‌فرستد. */
export type SafetyMessage = {
  id: string;
  authorName?: string;
  location?: string;
  text: string;
  /** زمان ثبت به‌صورت ISO 8601. */
  createdAt: string;
};

export type CommentInput = { authorName?: string; text: string };

export type MessageInput = { authorName?: string; location?: string; text: string };
