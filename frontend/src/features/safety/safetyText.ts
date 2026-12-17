/**
 * اعتبارسنجی و قالب‌بندی متن‌های بخش ایمنی. Pure module.
 */
import type { CommentInput, MessageInput } from './safetyTypes.ts';

export const MAX_NAME_LENGTH = 50;
export const MAX_LOCATION_LENGTH = 50;
export const MAX_TEXT_LENGTH = 500;

/**
 * نتیجهٔ اعتبارسنجی. هر دو شاخه همهٔ کلیدها را دارند (یکی اختیاری) تا بدون narrowing
 * هم قابل دسترسی باشند؛ پروژه با strict: false کامپایل می‌شود.
 */
export type ValidationResult<T> =
  | { ok: true; value: T; error?: undefined }
  | { ok: false; value?: undefined; error: string };

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

/** مدت ویدیو را به‌صورت دقیقه:ثانیه با ارقام فارسی نشان می‌دهد. */
export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return toFaDigits(`${minutes}:${String(seconds).padStart(2, '0')}`);
}

/** نویسه‌های کنترلی و فاصله‌های تکراری را حذف می‌کند تا متن ذخیره‌شده یک‌خطی و امن باشد. */
export function cleanText(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function validateOptionalName(value: string | undefined): ValidationResult<string | undefined> {
  const name = cleanText(value ?? '');
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `نام نباید بیش از ${toFaDigits(MAX_NAME_LENGTH)} نویسه باشد.` };
  }
  return { ok: true, value: name || undefined };
}

function validateOptionalLocation(value: string | undefined): ValidationResult<string | undefined> {
  const location = cleanText(value ?? '');
  if (location.length > MAX_LOCATION_LENGTH) {
    return { ok: false, error: `محل نباید بیش از ${toFaDigits(MAX_LOCATION_LENGTH)} نویسه باشد.` };
  }
  return { ok: true, value: location || undefined };
}

function validateRequiredText(value: string, label: string): ValidationResult<string> {
  const text = cleanText(value ?? '');
  if (!text) return { ok: false, error: `متن ${label} الزامی است.` };
  if (text.length > MAX_TEXT_LENGTH) {
    return { ok: false, error: `متن ${label} نباید بیش از ${toFaDigits(MAX_TEXT_LENGTH)} نویسه باشد.` };
  }
  return { ok: true, value: text };
}

export function validateCommentInput(input: CommentInput): ValidationResult<CommentInput> {
  const name = validateOptionalName(input.authorName);
  if (!name.ok) return { ok: false, error: name.error };

  const text = validateRequiredText(input.text, 'دیدگاه');
  if (!text.ok) return { ok: false, error: text.error };

  return { ok: true, value: { authorName: name.value, text: text.value } };
}

export function validateMessageInput(input: MessageInput): ValidationResult<MessageInput> {
  const name = validateOptionalName(input.authorName);
  if (!name.ok) return { ok: false, error: name.error };

  const location = validateOptionalLocation(input.location);
  if (!location.ok) return { ok: false, error: location.error };

  const text = validateRequiredText(input.text, 'پیام');
  if (!text.ok) return { ok: false, error: text.error };

  return { ok: true, value: { authorName: name.value, location: location.value, text: text.value } };
}

/** زمان نسبی به فارسی؛ برای تاریخ‌های قدیمی‌تر از یک ماه، تاریخ کامل برمی‌گرداند. */
export function formatRelativeTime(isoDate: string, now: Date = new Date()): string {
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return '';

  const seconds = Math.max(0, Math.floor((now.getTime() - time) / 1000));
  if (seconds < 60) return 'لحظاتی پیش';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${toFaDigits(minutes)} دقیقه پیش`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${toFaDigits(hours)} ساعت پیش`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${toFaDigits(days)} روز پیش`;

  try {
    return toFaDigits(new Date(time).toLocaleDateString('fa-IR'));
  } catch {
    return toFaDigits(new Date(time).toISOString().slice(0, 10));
  }
}
