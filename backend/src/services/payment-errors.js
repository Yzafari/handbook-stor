import { AppError } from '../utils/response.util.js';

// ⚠ کوین: قبل از merge، مستندات رسمی خطاهای verify زرین‌پال v4 را باز کن و تأیید کن
// -50 (مبلغ ناهمخوان)، -51 (پرداخت ناموفق)، -54 (authority نامعتبر) دقیقاً همین معنا را دارند؛ اگر فرق دارد مجموعه را اصلاح کن و در گزارش بنویس.
const DEFINITIVE_VERIFY_FAILURE_CODES = new Set([-50, -51, -54]);

export function isDefinitiveVerifyFailure(error) {
  return error instanceof AppError
    && error.code === 'PAYMENT_VERIFICATION_FAILED'
    && DEFINITIVE_VERIFY_FAILURE_CODES.has(Number(error.details?.code));
}
