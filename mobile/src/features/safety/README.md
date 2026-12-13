# بخش ایمنی (پیام‌ها و اصول ایمنی)

ساختار فایل‌ها، کانال آپارات، کلیدهای ذخیره‌سازی محلی و روش جایگزینی سرویس آزمایشی با API.

## ساختار

| فایل | نقش |
|---|---|
| `config.ts` | تنظیمات کانال آپارات (`APARAT_CHANNEL`): آدرس endpoint، مدت کش، مهلت درخواست |
| `AparatService.ts` | دریافت و پارس فهرست ویدیوهای کانال، کش محلی با TTL، بازگشت به کش قدیمی در قطع ارتباط |
| `useAparatVideos.ts` | اتصال سرویس آپارات به `fetch` و حافظهٔ محلی |
| `safetyContent.ts` | عناوین دقیق بخش‌ها، پنج قاعده و چک‌لیست |
| `safetyTypes.ts` | مدل‌های `SafetyVideo`، `SafetyComment` و `SafetyMessage` |
| `safetyText.ts` | محدودیت طول، اعتبارسنجی و قالب‌بندی زمان و مدت |
| `safetyMessageService.ts` | `getSafetyMessage(description)` با قواعد کلیدواژه‌ای |
| `safetyVideoSource.ts` | اعتبارسنجی لینک و ساخت HTML پلیر مستقیم |
| `safetyPrintHtml.ts` | ساخت برگهٔ چاپ/PDF فقط با محتوای تب اصلی |
| `safetyService.ts` | سرویس mock (لایک، دیدگاه، پیام) روی storage تزریقی |
| `SafetyServiceProvider.tsx` | اتصال سرویس به حافظهٔ محلی کاربر |
| `printSafetySheet.ts` | چاپ با expo-print روی موبایل و پنجرهٔ چاپ مرورگر روی وب |
| `components/` | کامپوننت‌های رابط کاربری (`VideoPlayer`، `VideoPlaylist` و بقیه) |

## ویدیوهای کانال آپارات

فهرست ویدیوها از endpoint زیر خوانده می‌شود و فیلدهای `big_poster` (کاور) و `file_link`
(لینک مستقیم پخش) استخراج می‌شوند:

```
https://www.aparat.com/etc/api/videoByUser/username/DistributionNetwork_electric_ira
```

- پلیر اختصاصی است: ابتدا کاور و دکمهٔ پلی، سپس تگ `<video>` با کنترل‌های استاندارد.
  از iframe آمادهٔ آپارات استفاده نمی‌شود، پس تبلیغ و ویدیوی پیشنهادی نامرتبطی نمایش داده نمی‌شود.
- لینک‌های مستقیم آپارات امضاشده‌اند و پس از مدتی منقضی می‌شوند. به همین دلیل کش
  یک‌ساعته است (`cacheTtlMs` در `config.ts`) و در صورت خطای پخش، فهرست از نو از آپارات
  گرفته می‌شود.
- روی وب، درخواست مستقیم به آپارات ممکن است به‌خاطر CORS مسدود شود؛ در آن حالت صفحه
  آخرین فهرست ذخیره‌شده را نشان می‌دهد و پیام خطا می‌دهد.

## کلیدهای ذخیره‌سازی محلی

`localStore` هر کلید را با پیشوند `@handbook/<area>/<owner>` ذخیره می‌کند. روی وب،
AsyncStorage همان localStorage مرورگر است.

| area | owner | محتوا |
|---|---|---|
| `safety-aparat-videos` | `public` | `{ videos, fetchedAt }`؛ کش فهرست کانال |
| `safety-video-likes` | شناسهٔ کاربر | `{ [videoId]: { liked, count } }` |
| `safety-video-comments` | شناسهٔ کاربر | آرایهٔ `SafetyComment` |
| `safety-messages` | شناسهٔ کاربر | آرایهٔ `SafetyMessage` |
| `safety-checklist` | شناسهٔ کاربر | آرایهٔ برچسب‌های تیک‌خوردهٔ چک‌لیست |

هیچ دادهٔ حساسی ذخیره نمی‌شود: فقط نام اختیاری، متن پیام یا دیدگاه، زمان ثبت و وضعیت لایک.

## جایگزینی mock با API

کامپوننت‌ها فقط با شیء `SafetyService` کار می‌کنند، پس کافی است متدهای `safetyService.ts` با
endpointهای زیر جایگزین شوند (نام متدها و شکل خروجی‌ها در `safetyTypes.ts` مشخص است):

```
POST /api/safety/videos/:id/like
GET  /api/safety/videos/:id/comments
POST /api/safety/videos/:id/comments
POST /api/safety/messages
```

برای بررسی حالت‌های خطا و rollback لایک، در `SafetyServiceProvider.tsx` مقدار
`MOCK_FAIL_WRITES` را موقتاً `true` بگذارید؛ برای حذف تأخیر مصنوعی، `MOCK_LATENCY_MS` را `0` کنید.

`getSafetyMessage` هم async است و می‌توان بدنهٔ آن را با یک درخواست شبکه عوض کرد.

## تست

```
cd mobile
node --test
npx tsc --noEmit
```

تست‌های بخش ایمنی: `tests/safety-*.test.js` و `tests/aparat-service.test.js`.
