# سیاست نشست (Session Policy)

سیاست فعلی: **آخرین ورود برنده است (Last login wins)**.

- هر ورود موفق با رمز صحیح، در یک تراکنش دیتابیس همه‌ی refresh tokenهای فعال آن کاربر را باطل می‌کند، `tokenVersion` را یک واحد افزایش می‌دهد و یک session جدید می‌سازد.
- access tokenها با claim `tokenVersion` امضا می‌شوند. middleware احراز هویت نسخه توکن را با کاربر مقایسه می‌کند و توکن قدیمی را با ۴۰۱ رد می‌کند. WebSocket هم همین بررسی را دارد.
- refresh tokenها هم `tokenVersion` ذخیره می‌کنند و در `/auth/refresh` هم `revokedAt` و هم `tokenVersion` بررسی می‌شود.
- رمز اشتباه، session فعلی را باطل نمی‌کند.
- `logout` فقط refresh token ارائه‌شده (session خودش) را باطل می‌کند و به sessionهای دیگر کاری ندارد.
- باطل‌سازی در ورود برای همه‌ی پلتفرم‌ها (WEB و MOBILE) است.

## تغییر رفتار در آینده

اگر بعداً «چند دستگاه هم‌زمان» خواسته شد، باید رفتار revoke تغییر کند:

1. در `createSession` (`backend/src/services/auth.service.js`) فراخوانی `tx.refreshToken.updateMany` که همه‌ی توکن‌های فعال را باطل می‌کند حذف شود (یا به همان پلتفرم/دستگاه محدود شود).
2. افزایش `tokenVersion` در ورود حذف شود، چون هر access token قدیمی را روی همه‌ی دستگاه‌ها باطل می‌کند.
3. ایندکس یکتای جزئی `RefreshToken_one_active_per_user_platform` باید بازبینی شود تا بیش از یک session فعال در هر پلتفرم مجاز باشد.
