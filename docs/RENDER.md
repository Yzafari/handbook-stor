# استقرار بک‌اند روی Render (حالت production)

این راهنما فقط بک‌اند را پوشش می‌دهد. فرانت فعلاً همین‌جا مستقر نمی‌شود.

`env.js` در `NODE_ENV=production` سخت‌گیر است و اگر یکی از مقادیر زیر نباشد، برنامه
عمداً بالا نمی‌آید. این رفتار درست است؛ برای همین همهٔ مقادیر را قبل از اولین دیپلوی
در Dashboard تنظیم کنید.

## ۱. سرویس Web Service

- Type: **Web Service**، Runtime: **Docker**.
- Root Directory: خالی (ریشهٔ مخزن).
- Dockerfile Path: `backend/Dockerfile`
- Docker Build Context: `backend`
- Health Check Path: `/api/health`
- Plan: پولی (Free بعد از ۱۵ دقیقه بی‌کاری sleep می‌کند و ۵۱۲MB رم دارد).
- Region: نزدیک‌ترین منطقه به دیتابیس و Redis.

`CMD` در `backend/Dockerfile` خودش `npx prisma migrate deploy` را اجرا می‌کند، پس
جدول‌ها در اولین بوت ساخته می‌شوند. اگر به‌جای Docker از Buildpack استفاده کردید:

```bash
# Build
npm ci && npx prisma generate
# Start
npx prisma migrate deploy && node src/server.js
```

`PORT` را Render خودش تعیین می‌کند؛ مقدار آن را دستی تنظیم نکنید.

## ۲. متغیرهای محیطی اجباری

| متغیر | مقدار |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | connection string داخلی Render Postgres |
| `JWT_ACCESS_SECRET` | تصادفی، حداقل ۳۲ کاراکتر |
| `ENCRYPTION_KEY` | دقیقاً ۶۴ کاراکتر هگز |
| `PAYMENT_WEBHOOK_SECRET` | تصادفی، حداقل ۱۶ کاراکتر |
| `DATACENTER_SIGNING_SECRET` | تصادفی، حداقل ۳۲ کاراکتر |
| `DATACENTER_INTERNAL_TOKEN` | تصادفی، حداقل ۳۲ کاراکتر |
| `DATACENTER_PUBLIC_URL` | آدرس HTTPS ذخیره‌سازی اسناد |
| `DATACENTER_URL` | آدرس HTTPS سرویس ذخیره‌سازی |
| `FRONTEND_URL` | `https://...` |
| `APP_BASE_URL` | `https://...` |
| `CORS_ORIGINS` | مبدأ دقیق و بدون اسلش پایانی، مثلاً `https://app.example.com` |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAME_SITE` | `lax` برای هم‌مبدأ، `none` اگر فرانت دامنهٔ دیگری دارد |
| `ZARINPAL_MERCHANT_ID` | مرچنت واقعی |
| `ZARINPAL_SANDBOX` | `false` |
| `ZARINPAL_CALLBACK_URL` | `https://...` |
| `REDIS_URL` | `rediss://...` با رمز |
| `OPENSEARCH_URL` | `https://...` |
| `OPENSEARCH_USERNAME` / `OPENSEARCH_PASSWORD` | اعتبارنامهٔ OpenSearch |

`NODE_EXTRA_CA_CERTS` را روی Render تنظیم نکنید، مگر گواهی سرویس‌ها self-signed باشد؛
برای سرویس‌های مدیریت‌شده گواهی عمومی کافی است.

## ۳. سرویس‌های وابسته

- **Postgres**: از Render بسازید و `DATABASE_URL` را از آن بردارید. نسخهٔ رایگان بعد از
  ۳۰ روز منقضی می‌شود.
- **Key Value (Redis)**: پلن رایگان هم وجود دارد، ولی URL داخلی آن `redis://` است و
  `env.js` در production فقط `rediss://` را می‌پذیرد. یا از پلن پولی با TLS استفاده کنید،
  یا آدرس بیرونی `rediss://` را بدهید.
- **OpenSearch**: Render سرویس مدیریت‌شدهٔ OpenSearch ندارد. باید روی میزبان دیگری با
  HTTPS و اعتبارنامه بالا بیاید، وگرنه برنامه استارت نمی‌شود.
- **ذخیره‌سازی اسناد (datacenter)**: باید روی میزبانی با HTTPS مستقر شود. تنها استثنا
  نام سرویس `document-storage` روی شبکهٔ خصوصی compose است که روی Render وجود ندارد.

## ۴. نکات پس از دیپلوی

- بررسی سلامت: `curl https://<service>.onrender.com/api/health`
- فایل‌های `/uploads` روی دیسک کانتینر هستند و با هر دیپلوی پاک می‌شوند. اگر لازم‌اند،
  یک Disk روی مسیر `UPLOAD_DIR` مانت کنید.
- لاگ‌ها را در تب Logs ببینید؛ خطای `Invalid environment configuration` یعنی یکی از
  مقادیر بند ۲ ناقص است.
- اولین کاربر مدیر را با `SEED_SUPER_ADMIN_EMAIL` و `SEED_SUPER_ADMIN_PASSWORD` و اجرای
  `node prisma/seed.js` بسازید.
