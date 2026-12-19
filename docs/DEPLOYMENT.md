# راهنمای اجرای محیط توسعه

## همهٔ سرویس‌ها با Docker

```bash
cp .env.example .env   # سپس JWT_ACCESS_SECRET، ENCRYPTION_KEY، PAYMENT_WEBHOOK_SECRET و DATACENTER_SIGNING_SECRET را پر کنید
./scripts/setup.sh
docker compose up -d
```

Compose از تصاویر `backend/Dockerfile` و `frontend/Dockerfile` ساخته می‌شود، قبل از بالا آمدن API مهاجرت‌های Prisma را اعمال می‌کند و فقط پس از healthy شدن دیتابیس و API سرویس بعدی را بالا می‌آورد. هیچ secretی در `docker-compose.yml` hardcode نشده است و اجرا بدون `.env` معتبر عمداً شکست می‌خورد.

## Backend (اجرای مستقیم)
1. وارد پوشه `backend` شوید.
2. `npm ci` را اجرا کنید.
3. `.env.example` را به `.env` کپی و مقادیر واقعی را وارد کنید.
4. `npx prisma generate` را اجرا کنید.
5. پس از تهیه پشتیبان دیتابیس، `npx prisma migrate deploy` را اجرا کنید.
6. `npm run check` و `npm test` را اجرا کنید.
7. API را با `npm run dev` یا `npm start` اجرا کنید.
8. پردازش اسناد و OCR را در یک Worker جداگانه با `npm run worker:all` اجرا کنید؛ Worker باید به PostgreSQL، دیتاسنتر و OpenSearch دسترسی شبکه‌ای داشته باشد.
9. برای ورود کتابخانهٔ موجود، ابتدا `DOCUMENT_IMPORT_DIR` را تنظیم و `npm run documents:import -- --dry-run` را اجرا کنید؛ پس از بررسی گزارش، `npm run documents:import` را اجرا کنید.

## Mobile
1. وارد پوشه `mobile` شوید.
2. `.env.example` را به `.env` کپی و `EXPO_PUBLIC_API_URL` را تنظیم کنید؛ مقدار باید خود مسیر API را هم شامل شود (مثلاً `https://api.example.com/api/v1`). این متغیر در زمان build داخل باندل قرار می‌گیرد و برای بیلد release الزامی است.
3. `npm ci` را اجرا کنید.
4. به دلیل SQLCipher و دوربین، Expo Go کافی نیست؛ `npx expo prebuild` و سپس `npx expo run:android` را اجرا کنید. برای iOS، روی macOS از `npx expo run:ios` استفاده کنید.

## نکات Production
- از `.env.example` در Production استفاده نکنید؛ همه secretها باید تصادفی، منحصربه‌فرد و خارج از مخزن نگهداری شوند.
- TLS، CORS allowlist، `COOKIE_SAME_SITE`، backup، log retention و مانیتورینگ را قبل از انتشار تنظیم کنید. اگر فرانت‌اند و API واقعاً cross-site هستند، `COOKIE_SAME_SITE=none` و HTTPS برای هر دو cookie لازم است؛ استقرار هم‌مبدأ پشت reverse proxy ترجیح دارد.
- دیتاسنتر فایل و Search Engine را روی منابع جدا از API اصلی مستقر کنید. در Production، `DATACENTER_PUBLIC_URL` را به HTTPS storage host تنظیم کنید و `DATACENTER_SIGNING_SECRET` مستقل و حداقل ۳۲ کاراکتری را بین API و storage به‌صورت امن هماهنگ کنید؛ لینک‌های فایل با HMAC و عمر ۱۲۰ ثانیه صادر می‌شوند و دانلود مستقیماً از Storage انجام می‌شود. در توسعه، خالی‌گذاشتن `DATACENTER_PUBLIC_URL` باعث استفاده از API proxy می‌شود. در Production، TLS و احراز هویت OpenSearch را فعال کنید؛ تنظیمات compose این بسته برای توسعه/شبکه خصوصی است.
- Redis را فقط به شبکه خصوصی متصل کنید؛ در Production متغیر `REDIS_URL` باید `rediss://` باشد. Redis برای cache، شمارندهٔ مشترک rate limit بین چند API replica و pub/sub اتاق‌های WebSocket استفاده می‌شود. در Production، محدودکننده‌های چت (`chat-message` و `chat-upload`) هنگام قطعی Redis به‌جای fallback محلی با خطای `503 RATE_LIMIT_STORE_UNAVAILABLE` شکست می‌خورند تا قطعی سرویس پنهان نماند؛ سایر محدودکننده‌ها fallback محلی همان replica را دارند. Redis cache است و نباید تنها محل نگهداری داده باشد.
- شبکهٔ مشترک `handbook_datacenter_net` را استک اصلی می‌سازد. پس اول `docker compose up -d` را اجرا کنید و بعد سرویس‌های دیتاسنتر را بالا بیاورید؛ وگرنه آن فایل با خطای «network not found» متوقف می‌شود.
- برای اجرای محلی سرویس‌های دیتاسنتر: `docker compose --env-file backend/.env -f docker-compose.datacenter.yml up -d opensearch redis document-storage`. برای Workerهای جداگانهٔ ایندکس و OCR، `WORKER_DATABASE_URL` را در `backend/.env` تنظیم و `docker compose --env-file backend/.env -f docker-compose.datacenter.yml up -d document-index-worker ocr-worker` را اجرا کنید. برای استقرار واقعی، Storage و OpenSearch را روی میزبان‌های جدا با دیسک پایدار، Snapshot و Backup مستقل مستقر کنید.
- قبل از هر Migration نسخه پشتیبان و برنامه بازگشت داشته باشید.
- فایل‌های `/uploads` (آواتار و پیوست‌ها) روی دیسک خود کانتینر نوشته می‌شوند. در compose این مسیر یک volume است. روی میزبانی که دیسک پایدار ندارد، با هر ری‌استارت یا دیپلوی پاک می‌شود؛ برای نگه‌داشتن آن‌ها یک دیسک پایدار روی مسیر `UPLOAD_DIR` مانت کنید.
- استقرار روی سرور production در `docs/SERVER.md` توضیح داده شده است.

## Nginx، WebSocket و آپلود چت

پنل (`frontend/nginx.conf`) این مسیرها را به `BACKEND_ORIGIN` پروکسی می‌کند و باید بعد از هر تغییر در reverse proxy بازبینی شود:

- `/api/` و مسیرهای آپلود سنگین مثل `/api/v1/documents` (سقف `client_max_body_size` هر location جداست).
- `/api/v1/chat/uploads` با `client_max_body_size 3m`؛ سقف واقعی اپ برای هر فایل پیوست ۲ مگابایت است و ۳ مگابایت فقط فضای multipart را پوشش می‌دهد.
- `/uploads/` برای نمایش تصویر/فایل پیوست‌های چت و آواتارها روی همان دامنهٔ پنل.
- `/ws` با `proxy_http_version 1.1`، هدرهای `Upgrade` و `Connection "upgrade"` و `proxy_read_timeout`/`proxy_send_timeout` برابر `3600s` تا اتصال WebSocket چت وسط درخواست قطع نشود.

CSP پنل باید در `connect-src` هم `'self'`، هم `${BACKEND_ORIGIN}` و هم `${BACKEND_WS_ORIGIN}` را داشته باشد (`img-src` از قبل `blob:` را برای پیش‌نمایش تصویر چت دارد). اسکریپت `frontend/docker-entrypoint.d/10-backend-origin.sh` مقدار `BACKEND_WS_ORIGIN` را از `BACKEND_ORIGIN` می‌سازد (`https://` → `wss://` و `http://` → `ws://`) و ایمیج پیش‌فرض `ws://backend:3000` دارد؛ فقط اگر دامنهٔ WebSocket با دامنهٔ API فرق دارد آن را دستی تنظیم کنید.

اگر TLS را جدا با `deploy/nginx/api.conf.example` تمام می‌کنید، همان locationهای `/ws` (با هدرهای Upgrade و timeout ۳۶۰۰ ثانیه) و `/api/v1/chat/uploads` (با `client_max_body_size 3m`) و `connect-src 'self' wss://api.example.com` را در سرور API اضافه کنید.

اجرای چند instance از API: هر instance با کانال Redis `handbook:realtime:events` (قابل تغییر با `REALTIME_PUBSUB_CHANNEL`) رویدادهای چت را بین خودشان همگام می‌کنند. برای غیرفعال‌کردن pub/sub در توسعه/تست `REALTIME_PUBSUB=off` بگذارید؛ در این حالت فقط سوکت‌های همان instance رویداد را می‌گیرند.

## OpenSearch: رمز admin و TLS

- PKI و رمز admin با یک دستور ساخته می‌شوند:
  `OPENSEARCH_ADMIN_PASS='<رمز قوی>' ./deploy/generate-certs.sh`
  خروجی در `certs/` است و در git نادیده گرفته می‌شود.
- **تنها منبع حقیقت رمز admin، فایل `certs/internal_users.yml` است.** اسکریپت مقدار `OPENSEARCH_ADMIN_PASS` را با bcrypt هش می‌کند و در کلید `admin.hash` می‌نویسد. `docker-compose.datacenter.yml` همین فایل را روی نسخهٔ داخل ایمیج مونت می‌کند و پلاگین امنیتی در اولین بوت (به‌خاطر `plugins.security.allow_default_init_securityindex=true`) ایندکس امنیتی را از آن می‌سازد.
- `OPENSEARCH_INITIAL_ADMIN_PASSWORD` عمداً تنظیم **نمی‌شود**: آن متغیر فقط توسط `install_demo_configuration.sh` خوانده می‌شود و با `DISABLE_INSTALL_DEMO_CONFIG=true` این اسکریپت هرگز اجرا نمی‌شود. نگه‌داشتنش فقط این توهم را می‌ساخت که رمز از env می‌آید.
- کلاینت‌ها (`backend` و هر دو ورکر) با `OPENSEARCH_USERNAME=admin` و `OPENSEARCH_PASSWORD=${OPENSEARCH_ADMIN_PASS}` وصل می‌شوند؛ یعنی همان رمزی که در `internal_users.yml` هش شده است. روی خود سرویس `opensearch` این دو متغیر فقط برای healthcheck خوانده می‌شوند و OpenSearch آن‌ها را به‌عنوان setting نمی‌شناسد.
- اعتماد TLS از `certs/root-ca.pem` می‌آید که با `NODE_EXTRA_CA_CERTS` در همهٔ کانتینرها مونت شده است.

### اگر بوت OpenSearch یا ورود ناموفق بود

1. لاگ را ببینید: `docker compose -f docker-compose.datacenter.yml logs opensearch | tail -50`
2. اگر خطا مربوط به ایندکس امنیتی یا رمز بود، پیکربندی امنیتی را دستی اعمال کنید (با گواهی admin که همان اسکریپت ساخته است):

   ```bash
   docker compose -f docker-compose.datacenter.yml exec opensearch \
     bash plugins/opensearch-security/tools/securityadmin.sh \
       -cd config/opensearch-security \
       -icl -nhnv -h localhost -p 9200 \
       -cacert config/certs/root-ca.pem \
       -cert config/certs/admin.pem \
       -key config/certs/admin-key.pem
   ```

3. صحت را بررسی کنید: `curl --cacert certs/root-ca.pem -u admin:"$OPENSEARCH_ADMIN_PASS" https://127.0.0.1:9200/_cluster/health` باید 200 بدهد و همان درخواست بدون `-u` باید 401 بدهد.
4. **تغییر رمز روی volume موجود**: ایندکس امنیتی فقط یک‌بار ساخته می‌شود، پس عوض‌کردن `OPENSEARCH_ADMIN_PASS` یا `internal_users.yml` به‌تنهایی اثری ندارد. `rm -rf certs` بزنید، اسکریپت را با رمز جدید اجرا کنید و بعد دستور `securityadmin.sh` بند ۲ را اجرا کنید تا اعمال شود. اگر داده‌ای ندارید، ساده‌ترین مسیر پاک‌کردن volume (`docker compose -f docker-compose.datacenter.yml down -v`) و بوت تازه است.

## Frontend پنل مدیریت
1. وارد پوشه `frontend` شوید.
2. `npm ci` را اجرا کنید.
3. `npm run build` برای ساخت نسخه انتشار یا `npm run dev` برای توسعه اجرا شود.
4. Vite به‌صورت پیش‌فرض API را به `http://localhost:3000` پروکسی می‌کند؛ در صورت تغییر پورت بک‌اند، `vite.config.js` نیز باید هماهنگ شود.

## آدرس API موبایل
- Android Emulator معمولاً برای دسترسی به میزبان توسعه از `http://10.0.2.2:3000` استفاده می‌کند.
- iOS Simulator معمولاً می‌تواند از `http://localhost:3000` استفاده کند.
- گوشی واقعی باید از IP شبکه محلی رایانه/سرور استفاده کند؛ در Production فقط HTTPS.

## پشتیبان‌گیری و بازیابی

- برای PostgreSQL، اسکریپت `backend/scripts/backup-database.sh` را روزانه با کاربر محدود و `DATABASE_URL` اجرا کنید؛ خروجی custom-format و SHA-256 تولید می‌شود.
- روی میزبان دیتاسنتر، `datacenter/scripts/backup-storage.sh` را برای snapshot افزایشی مبتنی بر hard-link اجرا کنید. `DATACENTER_STORAGE_DIR` باید مسیر volume واقعی Storage باشد و `BACKUP_DIR` روی دیسک/میزبان مستقل قرار گیرد.
- Backup دیتابیس و فایل‌ها باید در مقصدی جدا، رمزگذاری‌شده و خارج از میزبان اصلی نگهداری شود. سیاست پیشنهادی: روزانه، نگهداری حداقل ۱۴ نسخه، یک نسخهٔ هفتگی خارج از سایت و آزمون بازیابی ماهانه.
- OpenSearch منبع حقیقت نیست؛ در صورت خرابی، پس از بازیابی PostgreSQL و فایل‌ها، ایندکس با `npm run documents:reindex` بازسازی می‌شود. پنل مدیریت در مسیر `/admin/documents` برای بارگذاری، مشاهدهٔ وضعیت، ایندکس مجدد، حذف نرم و بازیابی اسناد قرار دارد.
- قبل از اتکا به Backup، بازیابی آزمایشی را روی محیط جداگانه انجام دهید. اجرای Backup به‌تنهایی اثبات قابل‌بازیابی‌بودن آن نیست.


## گزارش خطا (Sentry)

- `SENTRY_DSN` اختیاری است؛ اگر خالی بماند SDK مقداردهی نمی‌شود و خطاها فقط در لاگ‌ها ثبت می‌شوند (توسعهٔ محلی بدون تنظیم اضافه کار می‌کند).
- در production مقدار DSN را از پروژهٔ Sentry بگیرید و `SENTRY_TRACES_SAMPLE_RATE` را بین ۰ و ۱ تنظیم کنید (۰ یعنی بدون tracing).
- خطاهای 5xx از طریق `Sentry.setupExpressErrorHandler` ثبت می‌شوند؛ خطاهای 4xx عمداً ارسال نمی‌شوند.

## محدودیت حافظهٔ Workerها

سه متغیر محیطی رفتار workerهای ایندکس و OCR را کنترل می‌کنند:

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `WORKER_MAX_OLD_SPACE_MB` | `512` | سقف heap قدیمی V8 برای هر worker (حداقل ۶۴). هم در supervisor و هم در اسکریپت‌های `npm run worker:*` اعمال می‌شود. |
| `WORKER_HEAP_RESTART_RATIO` | `0.9` | اگر heap بین دو job به این نسبت از سقف برسد، worker با کد ۱ و یک پیام لاگ خارج می‌شود تا supervisor آن را با backoff دوباره اجرا کند (۰.۵ تا ۰.۹۹). |
| `WORKER_CHILD_MAX_AS_MB` | `0` | سقف اختیاری address space برای ابزارهای بومی (`tesseract`/`ocrmypdf`/`pdftotext`) با `prlimit`؛ فقط لینوکس و فقط اگر `prlimit` نصب باشد. صفر یعنی غیرفعال. |

نکته: `--max-old-space-size` فقط heap قدیمی V8 را محدود می‌کند؛ برای مهار فایل‌های مخرب که ابزار بومی را درگیر می‌کنند، `WORKER_CHILD_MAX_AS_MB` را متناسب با حافظهٔ کانتینر تنظیم کنید (مثلاً `2048`).

## مهاجرت CronLease

قفل کرون‌جاب‌ها در نبود Redis به جدول `CronLease` وابسته است. این جدول با مهاجرت `20261210000000_add_cron_lease` ساخته می‌شود؛ پیش از استقرار این نسخه روی هر محیط، مسیر استاندارد مهاجرت را اجرا کنید:

```bash
npx prisma migrate deploy
```

سپس `npx prisma generate` را در ایمیج/محیط اجرا کنید تا کلاینت `prisma.cronLease` در دسترس باشد. اگر مرحلهٔ مهاجرت جا بیفتد، مسیر fallback قفل در نبود Redis با خطای «relation CronLease does not exist» شکست می‌خورد و jobهای زمان‌بندی‌شده اجرا نمی‌شوند (خود API بالا می‌آید).
