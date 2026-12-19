# استقرار روی سکوکلود (PaaS)

سکوکلود یک PaaS است: root ندارید، ولی هر اپلیکیشن با کنترل کامل روی فایل‌هایش،
متغیرهای محیطی، دامنه و دیسک اجرا می‌شود. دیتابیس هم DBaaS است. پس `docker compose`
روی این سرویس اجرا نمی‌شود؛ به‌جایش هر بخش استک یک اپ یا یک سرویس مدیریت‌شده است.

`env.js` در `NODE_ENV=production` سخت‌گیر است. اگر یکی از مقادیر بند ۳ ناقص باشد،
API عمداً بالا نمی‌آید؛ این رفتار درست است.

## ۱. چه چیزی باید ساخته شود

| بخش | نوع در سکوکلود | مسیر Dockerfile | پورت | health |
|---|---|---|---|---|
| API | اپ Docker | `backend/Dockerfile` (کانتکست `backend/`) | ۳۰۰۰ | `/api/health` |
| پنل | اپ Docker | `frontend/Dockerfile` (کانتکست `frontend/`) | ۸۰ | `/healthz` |
| ذخیره‌سازی اسناد | اپ Docker | `datacenter/Dockerfile` (کانتکست `datacenter/`) | ۸۰۸۱ | `/health` |
| PostgreSQL | DBaaS | — | — | — |
| Redis | سرویس Redis پنل | — | — | — |
| OpenSearch | اپ Docker یا سرویس جست‌وجوی مدیریت‌شده (بند ۶) | `deploy/opensearch/Dockerfile` | ۹۲۰۰ | `/_cluster/health` |
| ورکر ایندکس و OCR (اختیاری) | دو اپ Docker | `backend/Dockerfile.worker` | — | — |

هر سه اپ Docker و اپ ورکرها از همان ریپو ساخته می‌شوند. اگر پنل «کانتکست بیلد» جدا از
مسیر Dockerfile می‌خواهد، همان پوشهٔ کنار Dockerfile را بدهید.

## ۲. دیسک پایدار

فایل‌سیستم اپ‌ها موقتی است. بدون دیسک، هر دیپلوی آپلودها را پاک می‌کند:

- اپ API: یک دیسک روی `/app/uploads` (آواتار، پیوست‌ها، فایل‌های فروشگاه).
- اپ ذخیره‌سازی اسناد: یک دیسک روی `/var/lib/handbook-documents`.
- اپ OpenSearch: یک دیسک روی `/usr/share/opensearch/data`.

## ۳. متغیرهای محیطی اپ API

سه مقدار را با `openssl rand -hex 32` بسازید و جای دیگری نگه ندارید:

| متغیر | مقدار |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | رشتهٔ اتصال DBaaS (با `?schema=public`) |
| `JWT_ACCESS_SECRET` | `openssl rand -hex 32` |
| `PAYMENT_WEBHOOK_SECRET` | `openssl rand -hex 16` یا بیشتر |
| `DATACENTER_SIGNING_SECRET` | `openssl rand -hex 32` |
| `DATACENTER_INTERNAL_TOKEN` | `openssl rand -hex 32` |
| `ENCRYPTION_KEY` | دقیقاً ۶۴ کاراکتر هگز: `openssl rand -hex 32` |
| `FRONTEND_URL` | `https://app.example.com` |
| `APP_BASE_URL` | `https://app.example.com` (بازگشت پرداخت به همین دامنه می‌رود) |
| `CORS_ORIGINS` | `https://app.example.com` (بدون مسیر و اسلش پایانی) |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAME_SITE` | `lax` |
| `DATACENTER_URL` | `https://files.example.com` |
| `DATACENTER_PUBLIC_URL` | `https://files.example.com` |
| `REDIS_URL` | `rediss://:<رمز>@<host>:<port>` |
| `OPENSEARCH_URL` | `https://<host>:9200` |
| `OPENSEARCH_USERNAME` | `admin` |
| `OPENSEARCH_PASSWORD` | رمز واقعی OpenSearch |
| `ZARINPAL_MERCHANT_ID` | مرچنت واقعی زرین‌پال |
| `ZARINPAL_SANDBOX` | `false` |
| `ZARINPAL_CALLBACK_URL` | `https://app.example.com/api/payment/verify` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | مقدار واقعی سرویس ایمیل |
| `MAIL_FROM` | `Handbook <no-reply@example.com>` |
| `UPLOAD_DIR` | `uploads` |
| `SENTRY_DSN` | اختیاری |

قاعده‌هایی که خطا می‌دهند:

- `REDIS_URL` باید `rediss://` باشد. اگر Redis پنل TLS ندارد، از یک Redis بیرونی با TLS
  استفاده کنید؛ `redis://` در production رد می‌شود.
- `OPENSEARCH_URL` باید `https://` باشد و نام‌کاربری و رمز داشته باشد.
- `DATACENTER_URL` فقط برای نام سرویس دقیق `document-storage` ساده HTTP را می‌پذیرد.
  در PaaS این نام وجود ندارد، پس باید HTTPS باشد.
- `NODE_EXTRA_CA_CERTS` را تنظیم نکنید: `certs/` مخصوص compose است.

`PORT` را پنل می‌دهد و کد آن را می‌خواند؛ اگر پنل مقدار می‌گذارد، دستی تکرار نکنید.

## ۴. متغیر محیطی اپ پنل

| متغیر | مقدار |
|---|---|
| `BACKEND_ORIGIN` | `https://` + آدرس اپ API |
| `BACKEND_WS_ORIGIN` | اختیاری؛ پیش‌فرض از `BACKEND_ORIGIN` ساخته می‌شود (`https` → `wss`) |

کانتینر پنل خودش `/api/`، `/uploads/` و `/ws` را به همین آدرس پروکسی می‌کند و مقدار پیش‌فرض
داخل ایمیج `http://backend:3000` (و WebSocket آن `ws://backend:3000`) است (برای compose). پس مرورگر با یک دامنه کار می‌کند:
نه CORS لازم است، نه `COOKIE_SAME_SITE=none`. برای همین هیچ متغیر بیلد زمانی (مثل
`VITE_API_BASE_URL`) لازم نیست.

چرا این راه مطمئن‌تر است: پنل با دامنهٔ خودش به API وصل می‌شود، ولی مرورگر همیشه به
دامنهٔ پنل حرف می‌زند. اگر پنل مستقیم به دامنهٔ API وصل شود، `/uploads/...` (آواتار و
پیوست‌ها) روی دامنهٔ پنل می‌ماند و ۴۰۴ می‌گیرد، و کوکی نشست هم cross-site می‌شود.

نکته‌های بالا آمدن کانتینر:

- اگر `BACKEND_ORIGIN` خالی بماند یا اصلاً داده نشود، اسکریپت راه‌انداز مقدار
  `http://backend:3000` را می‌گذارد. پس کانتینر به‌خاطر این متغیر بالا نمی‌ماند، ولی
  درخواست‌ها به بک‌اند نمی‌رسند؛ مقدار درست را بدهید.
- اسلش انتهای مقدار خودکار حذف می‌شود؛ وگرنه `/api/` بازنویسی می‌شود.
- مقدار باید با `https://` شروع شود، مسیر نداشته باشد و پورت اضافه نگیرد.
- `BACKEND_WS_ORIGIN` برای CSP به‌صورت خودکار از `BACKEND_ORIGIN` ساخته می‌شود
  (`https://` → `wss://` و `http://` → `ws://`)؛ فقط اگر دامنهٔ WebSocket جداست آن را
  دستی بدهید. location `/ws` در `frontend/nginx.conf` هدرهای Upgrade و timeout
  ۳۶۰۰ ثانیه دارد و `/api/v1/chat/uploads` سقف بدنهٔ ۳ مگابایتی دارد (سقف هر فایل در اپ
  ۲ مگابایت است)؛ `/uploads/` هم پروکسی می‌شود تا پیوست‌های چت روی دامنهٔ پنل باز شوند.
- برای چند API instance، Redis pub/sub (کانال `handbook:realtime:events`) رویدادهای اتاق‌های
  WebSocket را بین instanceها پخش می‌کند؛ در Production قطعی Redis باعث خطای 503 برای
  محدودکننده‌های چت می‌شود (نه fallback محلی).
- پنل باید به `/healthz` دسترسی داشته باشد؛ سلامت اپ از همین مسیر خوانده می‌شود.

## ۵. اپ ذخیره‌سازی اسناد

| متغیر | مقدار |
|---|---|
| `NODE_ENV` | `production` |
| `DATACENTER_INTERNAL_TOKEN` | همان مقدار اپ API |
| `DATACENTER_SIGNING_SECRET` | همان مقدار اپ API |
| `DATACENTER_STORAGE_DIR` | `/var/lib/handbook-documents` |

`DATACENTER_PORT` پیش‌فرض ۸۰۸۱ است. این اپ باید دامنهٔ HTTPS بگیرد (`files.example.com`)،
چون API در production آدرس ساده HTTP را قبول نمی‌کند.

## ۶. OpenSearch

`env.js` در production سه چیز می‌خواهد: `OPENSEARCH_URL` با `https://`، و
`OPENSEARCH_USERNAME` و `OPENSEARCH_PASSWORD` غیرخالی. کلاینت با `fetch` و اعتبارسنجی
استاندارد TLS وصل می‌شود و روی PaaS جایی برای گذاشتن CA خصوصی نیست (`certs/` مخصوص
compose است). پس گواهی endpoint باید از یک CA عمومی باشد.

### راه ۱: سرویس میزبانی‌شده (کم‌دردسرترین)

هر endpoint سازگار با OpenSearch 2.x که HTTPS عمومی و نام‌کاربری و رمز دارد.
فقط سه متغیر در اپ API:

| متغیر | مقدار |
|---|---|
| `OPENSEARCH_URL` | `https://<host>:443` |
| `OPENSEARCH_USERNAME` | کاربر سرویس |
| `OPENSEARCH_PASSWORD` | رمز همان کاربر |

بررسی قبل از دیپلوی (باید ۲۰۰ بدهد و بدون `-u` باید ۴۰۱ بدهد):

```bash
curl -fsS -u '<user>:<pass>' https://<host>/_cluster/health
```

### راه ۲: OpenSearch به‌صورت اپ Docker روی سکوکلود

اگر سرویس میزبانی‌شده ندارید، OpenSearch را خودتان به‌صورت اپ بالا بیاورید و TLS را به
لبهٔ پنل بسپارید:

1. یک اپ Docker بسازید با Dockerfile `deploy/opensearch/Dockerfile` (کانتکست
   `deploy/opensearch/`). پورت ۹۲۰۰، حداقل ۲GB رم، دیسک پایدار روی
   `/usr/share/opensearch/data`.
2. متغیرهای همان اپ:

   | متغیر | مقدار |
   |---|---|
   | `discovery.type` | `single-node` |
   | `plugins.security.ssl.http.enabled` | `false` (لبه HTTPS می‌سازد) |
   | `OPENSEARCH_INITIAL_ADMIN_PASSWORD` | رمز قوی؛ همین رمز برای `admin` استفاده می‌شود |
   | `OPENSEARCH_JAVA_OPTS` | `-Xms1g -Xmx1g` |

3. به این اپ دامنه بدهید، مثلاً `search.example.com`، با گواهی خود پنل. پروتکل upstream
   باید HTTP روی پورت ۹۲۰۰ باشد، چون TLS در لبه تمام می‌شود.
4. در اپ API:

   | متغیر | مقدار |
   |---|---|
   | `OPENSEARCH_URL` | `https://search.example.com` |
   | `OPENSEARCH_USERNAME` | `admin` |
   | `OPENSEARCH_PASSWORD` | همان `OPENSEARCH_INITIAL_ADMIN_PASSWORD` |

5. بررسی:

   ```bash
   curl -fsS -u admin:'<رمز>' https://search.example.com/_cluster/health
   ```

   اگر این ۲۰۰ داد و همان درخواست بدون `-u` ۴۰۱ داد، پلاگین امنیتی و رمز درست است.
6. بعد از اولین بوت API، ایندکس را بسازید: `npm run documents:reindex`.

نکته‌ها:

- بین لبهٔ پنل و کانتینر، ترافیک HTTP ساده است و فقط داخل شبکهٔ خصوصی پنل می‌گذرد.
  پورت ۹۲۰۰ را مستقیم عمومی نکنید؛ فقط دامنهٔ HTTPS را باز بگذارید. بدون رمز هیچ
  درخواستی قبول نمی‌شود و متن کامل اسناد فقط از این مسیر می‌رود.
- اگر پنل برای upstream فقط HTTPS قبول می‌کند، `plugins.security.ssl.http.enabled` را
  `true` بگذارید و در پنل گواهی را تأیید نکنید (skip verify). اگر پنل چنین گزینه‌ای ندارد،
  راه ۱ را انتخاب کنید.
- اگر `OPENSEARCH_INITIAL_ADMIN_PASSWORD` عوض شد، ایندکس امنیتی قبلی با رمز قدیمی
  می‌ماند. روی PaaS راه تعویض رمز، ساخت مجدد اپ با دیسک خالی و سپس
  `npm run documents:reindex` است.
- اگر OpenSearch در دسترس نباشد، API بالا می‌آید (چون فقط رشته‌های env بررسی می‌شوند)
  ولی health و جست‌وجو خطا می‌دهد و ورکر ایندکس کار نمی‌کند.
- `OPENSEARCH_DOCUMENT_INDEX`، `OPENSEARCH_TIMEOUT_MS` و
  `OPENSEARCH_INDEX_TIMEOUT_MS` اختیاری‌اند و پیش‌فرض‌شان درست است.

### چرا TLS داخل خود OpenSearch انتخاب نمی‌شود

اگر نصب‌کنندهٔ demo گواهی خودش را بسازد، گواهی self-signed است و کلاینت آن را رد
می‌کند (`self-signed certificate` در لاگ API). برای اعتماد به آن باید فایل CA را در
کانتینر API بگذارید و `NODE_EXTRA_CA_CERTS` را ست کنید؛ روی PaaS چنین مسیری برای
فایل گواهی ندارید. پس گواهی معتبر از لبهٔ پنل یا از سرویس میزبانی‌شده بگیرید.

## ۷. دامنه‌ها

در پنل سکوکلود هر اپ می‌تواند دامنهٔ اختصاصی بگیرد. در DNS رکورد را طبق راهنمای پنل
بسازید (CNAME یا A) و منتظر صدور گواهی بمانید. سه نام لازم است:

- `app.example.com` → اپ پنل
- `api.example.com` → اپ API (برای اپ موبایل و برای `BACKEND_ORIGIN`)
- `files.example.com` → اپ ذخیره‌سازی اسناد

`FRONTEND_URL`، `APP_BASE_URL` و `CORS_ORIGINS` باید همان دامنهٔ پنل باشند.

## ۸. مهاجرت و اولین کاربر مدیر

ایمیج API در شروع خودش `npx prisma migrate deploy` را اجرا می‌کند، پس جدول‌ها در اولین
بوت ساخته می‌شوند. اگر دیپلوی بدون مهاجرت بالا آمد، یک‌بار دستی اجرا کنید:

```
npx prisma migrate deploy
```

`backend/prisma/seed.js` مقدارها را از محیط همان اجرا می‌خواند. یک دستور موقت در
کنسول اپ یا CLI سکوکلود اجرا کنید و دو متغیر را همان‌جا بدهید:

```
SEED_SUPER_ADMIN_EMAIL=admin@example.com SEED_SUPER_ADMIN_PASSWORD='<رمز قوی>' node prisma/seed.js
```

اگر این دو متغیر نباشند، اسکریپت بی‌صدا رد می‌شود.

## ۹. ورکرها (اختیاری)

دو اپ دیگر از `backend/Dockerfile.worker` بسازید و دستور شروع را عوض کنید:

- `node src/workers/document-index.worker.js`
- `node src/workers/ocr.worker.js`

متغیرهای لازم: `DATABASE_URL`، `DATACENTER_URL`، `DATACENTER_INTERNAL_TOKEN`،
`DATACENTER_SIGNING_SECRET`، `OPENSEARCH_URL`، `OPENSEARCH_USERNAME`،
`OPENSEARCH_PASSWORD`، `REDIS_URL`. ایمیج ورکر خودش `tesseract`, `ocrmypdf` و
`poppler` را دارد. برای ایندکس مجدد نیازی به ورکر نیست: `npm run documents:reindex`.

## ۱۰. اپ موبایل

در GitHub یک secret با نام `EXPO_PUBLIC_API_URL` بسازید و مقدارش را کامل بدهید:

```
https://api.example.com/api/v1
```

گردش‌کار `.github/workflows/build-apk.yml` همین مقدار را در باندل APK می‌گذارد. اگر
مقدار خالی یا `example.com` باشد، بیلد فقط هشدار می‌دهد.

## ۱۱. پشتیبان و بازیابی

- دیتابیس: از پنل DBaaS یا CLI سکوکلود snapshot/`pg_dump` بگیرید. فرمت custom و
  `--no-owner --no-acl` مثل قبل: اگر می‌توانید `pg_dump` را از شبکهٔ مجاز اجرا کنید،
  همان دستور `docker compose exec postgres` سند compose را با `-h <host> -U <user>` بزنید.
- آپلودها و اسناد: از دیسک‌های بند ۲ snapshot بگیرید. بدون آن، دیتابیس رکوردهایی دارد که
  فایلشان نیست.
- OpenSearch منبع حقیقت نیست؛ بعد از بازیابی دیتابیس و فایل‌ها با
  `npm run documents:reindex` ایندکس را بازسازی کنید.
- یک نسخه از پشتیبان‌ها را بیرون سکوکلود نگه دارید.
- بازیابی کامل: دیتابیس را restore کنید، دیسک‌ها را به همان مسیرها برگردانید و اپ‌ها را
  دوباره دیپلوی کنید. `pg_restore --clean` جدول‌های موجود را پاک می‌کند و برگشت ندارد؛
  اول روی محیط آزمایشی امتحان کنید.

## ۱۲. به‌روزرسانی و CI/CD

- دستی: push روی شاخهٔ متصل به اپ، سپس Deploy از پنل. مهاجرت‌ها در بوت اجرا می‌شوند.
- خودکار: در GitHub Actions یک job با `SAKOO_API_KEY` (از Secrets) و دستور `sakoo deploy`
  بسازید. کلید را در ریپو نگذارید.
- قبل از هر دیپلوی که مهاجرت دارد پشتیبان بگیرید؛ مهاجرت ساختار جدول‌ها را عوض می‌کند و
  برگشت خودکار ندارد.

## ۱۳. چه چیزی روی PaaS استفاده نمی‌شود

`docker-compose.yml` و `docker-compose.datacenter.yml` فقط برای محیط توسعهٔ محلی‌اند،
همراه `deploy/generate-certs.sh`، `certs/`، بلوک nginx میزبان و `scripts/backup.sh`
(که روی میزبان `pg_dump` و مسیر `/app/uploads` می‌خواهد). این‌ها روی PaaS اجرا نمی‌شوند و
نباید به‌عنوان بخشی از استقرار حساب شوند.

## ۱۴. ارسال پیام ایمنی به بله

تب «همین الان، یک پیام ایمنی بفرست» فرم را در خود اپ پر می‌کند. سرور با ربات بله پیام را
به‌صورت خصوصی (PV) برای حساب مقصد می‌فرستد. اپ هیچ لینک عمیقی به بله باز نمی‌کند و توکن
ربات فقط روی سرور است.

| متغیر | مقدار |
|---|---|
| `BALE_BOT_TOKEN` | توکن ربات از BotFather بله |
| `BALE_TARGET_CHAT_ID` | `@handbook_tozi` یا شناسهٔ عددی حساب مقصد |
| `PUBLIC_API_URL` | آدرس عمومی همین API، مثل `https://api.example.com` |

- `BALE_API_BASE_URL` اختیاری است و پیش‌فرضش `https://tapi.bale.ai` است.
- `PUBLIC_API_URL` فقط برای ساخت لینک ویدیوی آپلودشده است. اگر خالی باشد، از
  `APP_BASE_URL` و سپس `http://localhost:<PORT>` استفاده می‌شود. پس در production آن را
  با `https://` بدهید.
- اگر `BALE_BOT_TOKEN` خالی باشد، مسیر با خطای `503 BALE_NOT_CONFIGURED` پاسخ می‌دهد.
- حساب مقصد باید یک‌بار به ربات `/start` بدهد؛ وگرنه بله پیام را رد می‌کند و API خطای
  `502 BALE_SEND_FAILED` برمی‌گرداند. اگر نام‌کاربری رد شد، `chat_id` عددی بگذارید.

مسیر:

```
POST /api/v1/safety/send-bale-pv
Content-Type: multipart/form-data

name:   نام فرستنده (۲ تا ۵۰ نویسه، الزامی)
place:  محل (حداکثر ۵۰ نویسه، اختیاری)
text:   متن پیام (۱ تا ۵۰۰ نویسه، الزامی)
video:  فایل ویدیو (اختیاری، حداکثر ۲۵ مگابایت)
```

پاسخ موفق: `200` با پیام «پیام شما با موفقیت به دست ما رسید». متن بله به این شکل است:

```
📥 پیام جدید از اپلیکیشن ایمنی
👤 نام کاربر: ...
📍 محل: ...
📝 متن پیام: ...
```

لینک ویدیو، اگر فایل آپلود شده باشد، به همین متن اضافه می‌شود. مسیر عمومی فایل
`/uploads/safety/<name>` است.

### پاک‌سازی خودکار ویدیوها

فایل‌های `uploads/safety` بعد از ۷ روز حذف می‌شوند:

- کرون داخلی API هر روز ساعت ۰۳:۳۰ این کار را می‌کند (`safety-uploads`).
- اجرای دستی: `npm run uploads:cleanup` از پوشهٔ `backend`.
- اگر `UPLOAD_DIR` را عوض کرده‌اید، همان مسیر پایه استفاده می‌شود.

## ۱۵. ورود با شماره موبایل و مهمان

- شماره موبایل شناسهٔ ورود اپ موبایل است و در ستون یکتای `User.phoneNumber` ذخیره می‌شود.
  `User.email` برای حساب‌های قدیمی و پنل وب اختیاری شده است.
- `POST /api/v1/auth/phone` با بدنهٔ `{ phoneNumber, password }` ورود یا ساخت حساب را
  انجام می‌دهد. `mode: "register"` فقط حساب جدید می‌سازد و `mode: "login"` فقط اجازهٔ
  ورود می‌دهد.
- توکن JWT فقط `sub` (شناسهٔ یکتای کاربر) و نقش را دارد. اشتراک و دسترسی پنل با همین
  شناسه کار می‌کنند؛ شماره موبایل فقط کلید پیدا کردن حساب است.
- مهاجرت `20261213120000_add_phone_number_login` ستون `phoneNumber` را می‌سازد و
  `email` را اختیاری می‌کند. ایمیج API آن را در بوت اجرا می‌کند.
- اپ موبایل تاریخ اولین اجرا را در `AsyncStorage` نگه می‌دارد. مهمان ۷ روز به همهٔ صفحات
  دسترسی دارد؛ بعد از آن فقط «بازار نرم‌افزار» باز است و بقیهٔ مسیرها به صفحهٔ قفل می‌روند.

## ۱۶. استانداردها و دانلود PDF از سکوکلاود

فایل‌های PDF استانداردها در فضای ذخیره‌سازی سکوکلاود نگه داشته می‌شوند. API فقط
فهرست و لینک دانلود را می‌سازد و فایل را روی سرور خودش ذخیره نمی‌کند.

### ۱۶.۱. آپلود فایل‌ها

1. در پنل سکوکلاود یک فضای ذخیره‌سازی (Bucket) بسازید. دسترسی خواندن عمومی
   (`public read`) را روشن کنید تا اپ بتواند فایل را با لینک ساده دانلود کند.
2. پوشهٔ `standards` را در همان Bucket بسازید و فایل‌های PDF را با همین نام‌ها
   آپلود کنید. نام هر فایل در `backend/src/data/standards.catalog.js` در فیلد
   `fileName` آمده است، مثل `standards/iec-60364.pdf`.
3. لینک پایهٔ فضای ذخیره‌سازی را از پنل بردارید. این لینک باید به پوشه یا مسیر
   ریشه‌ای اشاره کند که مسیر نسبی فایل به آن اضافه می‌شود. نمونه:

   ```
   SAKOOCLOUD_STORAGE_BASE_URL=https://files.example.com/handbook-bucket
   ```

   اگر پنل لینک کامل یک فایل را می‌دهد، بخش مسیر فایل را از آخر لینک حذف کنید؛
   فقط بخش پایه بماند. اسلش پایانی لازم نیست و اگر باشد حذف می‌شود.
4. در اپ API (و در `docker-compose` برای توسعه) متغیر را تنظیم کنید. اگر خالی
   بماند، `GET /api/v1/standards` فهرست را با `downloadUrl: null` و
   `available: false` برمی‌گرداند و اپ دکمهٔ دانلود را غیرفعال نشان می‌دهد.

| متغیر | مقدار |
|---|---|
| `SAKOOCLOUD_STORAGE_BASE_URL` | لینک پایهٔ فضای ذخیره‌سازی، مثل `https://files.example.com/handbook-bucket` |

### ۱۶.۲. مسیرهای API

```
GET /api/v1/standards
```

پاسخ: فهرست استانداردها با این فیلدها:

```json
{
  "items": [
    {
      "id": "iec-60364",
      "category": "تجهیزات",
      "code": "IEC 60364",
      "title": "تأسیسات الکتریکی فشار ضعیف",
      "summary": "...",
      "fileName": "standards/iec-60364.pdf",
      "mimeType": "application/pdf",
      "downloadUrl": "https://files.example.com/handbook-bucket/standards/iec-60364.pdf",
      "available": true
    }
  ],
  "storageConfigured": true
}
```

```
GET /api/v1/standards/:id
```

یک استاندارد را برمی‌گرداند. اگر شناسه پیدا نشود پاسخ
`404 STANDARD_NOT_FOUND` است. هر دو مسیر عمومی‌اند؛ مهمان هم می‌تواند فایل‌ها
را ببیند و دانلود کند.

### ۱۶.۳. اپ موبایل

صفحهٔ «استانداردها و دستورالعمل‌ها» (`mobile/src/app/standards.tsx`) فهرست را
از همین API می‌گیرد. با هر بار کلیک روی دکمهٔ دانلود:

1. فایل با `expo-file-system` در پوشهٔ `handbook-standards` حافظهٔ موقت ذخیره
   می‌شود. دانلود دوم همان فایل از نسخهٔ ذخیره‌شده استفاده می‌کند.
2. فایل با `expo-sharing` و برگهٔ اشتراک‌گذاری سیستم باز می‌شود؛ کاربر می‌تواند
   آن را در نمایشگر PDF ببیند یا ذخیره کند.

برای اضافه یا حذف یک استاندارد، فقط `backend/src/data/standards.catalog.js` را
تغییر دهید و فایل PDF هم‌نام را در سکوکلاود بگذارید. نیازی به تغییر کد اپ نیست.

فایل‌ها باید `application/pdf` باشند. اگر لینک عمومی نباشد، دانلود در اپ با
پیام خطا متوقف می‌شود؛ در آن حالت دسترسی خواندن را در پنل سکوکلاود بررسی کنید.
