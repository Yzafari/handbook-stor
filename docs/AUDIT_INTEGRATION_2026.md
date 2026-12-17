# گزارش ممیزی و یکپارچه‌سازی — Handbook Tozi (Mobile + Web)

تاریخ: 2026-12-17

## 1. وضعیت اولیه پروژه

- Backend: Express + Prisma (PostgreSQL)، API legacy `/api` و versioned `/api/v1`.
- Frontend: React (Vite) panel مدیریت/کاربر.
- Mobile: Expo/React Native با SQLite محلی، outbox sync، SecureStore.
- ماژول‌های مشترک از قبل: پروژه‌ها، گفت‌وگوی پروژه، دفترچه فنی، فروشگاه، اعلان‌ها، اصول ایمنی — همه از Backend مشترک استفاده می‌کنند.
- همگام‌سازی قبلی: polling (60s) + outbox push/pull؛ WebSocket وجود نداشت.
- امنیت دستگاه: فقط کنترل نشست بر اساس پلتفرم (WEB/MOBILE) روی RefreshToken؛ شناسه نصب و OTP جدید دستگاه وجود نداشت.
- SMS/OTP provider در پروژه پیکربندی نشده بود.

## 2. معماری نهایی اجراشده

- Selective Shared Architecture حفظ شد؛ بازنویسی کامل انجام نشد.
- Backend منبع حقیقت باقی ماند.
- Real-time: WebSocket احرازهویت‌شده روی `/ws` (JWT access token در query)، با اتاق‌های `project:<id>` و `user:<id>`، API publish برای سرویس‌ها.
- Device security: مدل‌های `Device`, `DeviceChallenge`, `SecurityEvent` + partial unique index (یک دستگاه ACTIVE به ازای هر کاربر/پلتفرم).
- Installation ID: موبایل (SecureStore + expo-crypto)، وب (localStorage + IndexedDB Web Crypto keypair).

## 3. ماژول‌های مشترک‌شده

- پروژه‌ها، گفت‌وگو، دفترچه فنی، فروشگاه، اعلان‌ها، اصول ایمنی — بدون تغییر معماری، از APIهای موجود استفاده می‌کنند.
- اعلان‌ها و پیام‌های پروژه اکنون رویداد real-time منتشر می‌کنند.
- تغییر اشتراک رویداد `subscription.updated` منتشر می‌کند.

## 4. ماژول‌های مستقل باقی‌مانده

- محاسبات تخصصی برق، ابزارهای مهندسی، قابلیت‌های وابسته به سخت‌افزار موبایل — بدون تغییر.

## 5. فایل‌های جدید

- backend/src/services/realtime.service.js
- backend/src/services/device.service.js
- backend/src/controllers/device.controller.js
- backend/src/routes/devices.routes.js
- backend/prisma/migrations/20261217170000_add_device_security/migration.sql
- frontend/src/utils/realtime.js
- frontend/src/utils/deviceIdentity.js
- mobile/src/core/realtime.ts
- mobile/src/core/security/installationId.ts

## 6. فایل‌های تغییرکرده

- backend/src/server.js (attach realtime)
- backend/src/routes/index.js, backend/src/routes/v1/index.js (devices)
- backend/src/services/notification.service.js (publish)
- backend/src/services/subscription.service.js (publish)
- backend/src/modules/projects/projects.service.js (publish chat.message.created)
- backend/prisma/schema.prisma (Device models)

## 7. تغییرات دیتابیس و Migrationها

- Migration `20261217170000_add_device_security` اعمال شد (Device, DeviceChallenge, SecurityEvent + partial unique index).

## 8. APIهای ایجاد/اصلاح‌شده

- GET/POST/DELETE `/api/devices` و `/api/v1/devices` (list, register, verify, revoke).
- WebSocket `/ws?token=<accessToken>`.

## 9. نحوه عملکرد همگام‌سازی بلادرنگ

- سرویس‌ها پس از commit موفق، رویداد را به اتاق/کاربر publish می‌کنند.
- کلاینت‌ها (وب/موبایل) به `/ws` متصل می‌شوند، رویدادها را دریافت و UI/Outbox sync را trigger می‌کنند.
- موبایل: رویدادهای created/updated/deleted باعث `runSync` می‌شوند.
- وب: subscribers callback دریافت می‌کنند؛ refetch توسط صفحات باید wire شود.

## 10. مدیریت دستگاه‌ها

- شناسه نصب: موبایل SecureStore، وب localStorage + IndexedDB keypair.
- ثبت دستگاه: اگر همان دستگاه ACTIVE باشد، touch؛ در غیر این صورت PENDING + چالش OTP.
- تأیید OTP: فقط پس از OTP معتبر، دستگاه قبلی همان پلتفرم revoke می‌شود و دستگاه جدید ACTIVE می‌شود.
- لغو دسترسی: revoke endpoint.

## 11. وضعیت امنیت و احراز هویت

- WebSocket فقط با access token معتبر و کاربر فعال متصل می‌شود.
- OTP واقعی (6 رقم) با hash ذخیره می‌شود؛ هرگز به کلاینت برگردانده نمی‌شود.
- محدودیت تلاش OTP (5) و انقضا (5 دقیقه).
- Rate limiting موجود روی API اعمال می‌شود.

## 12. وضعیت کنترل اشتراک

- اعتبار اشتراک در Backend کنترل می‌شود؛ تغییر وضعیت رویداد real-time منتشر می‌شود.

## 13. تست‌های اجراشده

- Backend `npm run check`: PASS (193 فایل JS، syntax/import OK). deployment check دارای خطای پیش‌موجود env (DATACENTER_URL) — غیرمرتبط.
- Backend tests: 252 pass, 1 fail (pre-existing: subscription-management "locks features only when the plan declares an explicit list").
- Frontend build: PASS.
- Mobile typecheck: PASS.

## 14. تست‌های اجرا‌نشده

- تست real-time دو دستگاه: NOT TESTED (نیاز به دو کلاینت واقعی).
- تست OTP end-to-end: BLOCKED (ارائه‌دهنده SMS پیکربندی نشده).
- تست دستگاه جدید (موبایل دوم/وب دوم): BLOCKED (وابسته به SMS).
- تست WebSocket reconnect و رویدادهای ازدست‌رفته: NOT TESTED.

## 15. خطاهای باقی‌مانده

- یک تست pre-existing ناموفق (subscription-management).
- SMS provider پیکربندی نشده: فلوی دستگاه جدید نمی‌تواند OTP را تحویل دهد.
- WebSocket در حال حاضر single-process است؛ برای multi-instance نیاز به Redis pub/sub.
- رویدادهای ازدست‌رفته پس از reconnect (catch-up) از طریق sync pull موجود پوشش داده می‌شود اما به صورت خودکار trigger نشده برای وب.

## 16. نیازهای Build جدید موبایل

- Expo build برای تست device security روی دستگاه واقعی.

## 17. نیازهای Deploy

- Backend: نصب `ws` (انجام شد)، اجرای migration جدید، تنظیم CORS برای WebSocket.
- Frontend: build جدید (انجام شد).
- Mobile: build جدید برای installation ID.

## 18. متغیرهای محیطی موردنیاز

- SMS_PROVIDER_URL, SMS_PROVIDER_API_KEY (برای OTP واقعی) — در صورت عدم تنظیم، فلوی دستگاه جدید 503 برمی‌گرداند.
- VITE_WS_URL / EXPO_PUBLIC_WS_URL (اختیاری؛ در غیر این صورت از origin API استخراج می‌شود).

## 19. مراحل راه‌اندازی

1. `cd backend && npm install` (ws اضافه شد).
2. `npx prisma migrate deploy` (migration device security).
3. `npx prisma generate`.
4. Backend start: `npm start`.
5. Frontend: `npm run build` + serve.
6. Mobile: `npx expo start` (برای تست).

## 20. نتیجه تست‌ها (خلاصه)

| تست | وضعیت |
|---|---|
| Backend check | PASS |
| Backend tests (252/253) | PASS (1 pre-existing fail) |
| Frontend build | PASS |
| Mobile typecheck | PASS |
| Real-time دو دستگاه | NOT TESTED |
| OTP end-to-end | BLOCKED (SMS) |
| WebSocket reconnect | NOT TESTED |
