# گزارش تکمیل نسخه وب — ۱۶ دسامبر ۲۰۲۶

## خلاصه اجرایی

- فایل‌های تغییر یافته (git status): **33**
- فایل‌های جدید/untracked: **70** (شامل همین گزارش)
- تست‌های اضافه‌شده در این مرحله: **۷ فایل تست / ۲۳ تست** (۱۷ بک‌اند + ۶ فرانت‌اند)
- migration فایل‌های نوشته‌شده (اجرا نشده): **۳**
- وضعیت Git: **هیچ add / commit / push / tag / branch انجام نشد.** همه تغییرات در worktree است.
- داده‌ها: **هیچ migration اجرا نشد و هیچ داده‌ای در هیچ جدولی UPDATE/DELETE/INSERT نشد.** تنها تغییر seed، افزودن یک بلوک ایجاد رکورد تست جدید (با محافظ feature flag و بدون دست‌زدن به رکوردهای موجود) در `backend/prisma/seed.js` است؛ seed نیز اجرا نشد.
- بررسی schema: `npx prisma validate` موفق بود.

## آنچه انجام شد

### اولویت ۱ — باز شدن مسیر خرید
- `listingSelect` و `toPublicListing` حالا `id` و `minOrderQuantity` را برمی‌گردانند (از قبل انجام شده بود؛ تست قرارداد حفظ شد).

### اولویت ۲ — APIهای فروشنده / فروشگاه / ادمین
- `GET /v1/market/seller/orders`، مسیرهای فایل و تاریخچه ایمپورت فروشنده و ادمین، `GET /v1/market/admin/reports/financial` (از قبل انجام شده بود).
- **جدید در این مرحله:** CRUD محصولات فروشنده:
  - `GET/POST /v1/market/seller/products`
  - `GET/PUT/DELETE /v1/market/seller/products/:id`
  - Soft delete با `isActive: false` و وضعیت `INACTIVE`؛ در صورت فعال بودن feature flag، `deletedAt` نیز ثبت می‌شود.
  - احراز دسترسی بر اساس مالک یا عضو فروشگاه تأییدشده.
  - Rate limit برای نوشتن (`sellerProductWriteLimiter`).
  - Audit log با `writeAudit` (MarketAuditLog موجود).
  - صفحه‌بندی از ابتدا (`page`, `limit`, `total`, `hasMore`) + فیلتر `?includeDeleted=true`.

### اولویت ۳ — داشبورد و گزارش ادمین
- `getDashboardStats` + مسیر `/admin/dashboard-stats` و گزارش مالی بازار (از قبل انجام شده بود).

### اولویت ۴ — ورود موبایلی وب
- فرم ورود «ایمیل یا شماره موبایل» + استفاده از `/auth/phone` با `mode: 'login'` (از قبل انجام شده بود).

### اولویت ۵ — ایمنی + migration
- `POST /v1/safety/messages` و صفحه ادمین بازبینی (از قبل انجام شده بود).
- **جدید در این مرحله:**
  - افزودن `location` و `videoUrl` به schema (nullable) و اعتبارسنجی ورودی.
  - Feature flag `SAFETY_METADATA_ENABLED` با select/write defensive: وقتی false است هیچ‌کدام از ستون‌های جدید در select/insert/update نیستند تا قبل از اجرای migration خطای «ستون وجود ندارد» رخ ندهد.
  - ذخیره `location` از فرم ایمنی و ذخیره `reviewNote` در تأیید/رد.
  - صفحه `admin/SafetyMessages.jsx`: نمایش محل، لینک ویدیو (یا «ثبت نشده»)، یادداشت بازبینی و ارسال آن.
  - migration افزایشی `add_safety_message_metadata` + rollback کامنت‌شده.
  - مستندسازی در `docs/MIGRATIONS.md`.

### اولویت ۶ — جست‌وجو (503)
- پاسخ `200 + searchEnabled:false` حفظ شد.
- **جدید در این مرحله:**
  - لاگ ساختاریافته `SEARCH_ENGINE_UNAVAILABLE` با `requestId`، `userId`، `query` و پیام خطا.
  - هدر `X-Search-Status: degraded`.
  - `// TODO(observability)` برای شمارنده متریک (پروژه سیستم متریک ندارد).
  - پیام دقیق فرانت: «جست‌وجو موقتاً در دسترس نیست، لطفاً چند لحظه بعد دوباره تلاش کنید» در `Standards.jsx` و `Search.jsx` از طریق `utils/search-status.js`.
  - تست‌های بک‌اند و فرانت + مستندسازی در `docs/API-CONVENTIONS.md`.

### اولویت ۷ — موارد تکمیلی
- **جدید در این مرحله:**
  - صفحه `SellerProducts.jsx` با جدول، فرم ایجاد/ویرایش (مودال)، تأیید حذف، صفحه‌بندی و سرویس `market-seller-products.service.js`.
  - مسیر `/seller/products` و لینک منوی «محصولات فروشگاه» در `DashboardLayout`.
  - صفحه `Opportunities.jsx`: **پیاده‌سازی واقعی** چون APIهای `GET /v1/market/auctions` و `GET /v1/market/jobs` از قبل در بک‌اند وجود داشتند (مزایده‌ها + فرصت‌های شغلی).
  - صفحه `Departments.jsx`: placeholder شفاف (API بک‌اند وجود ندارد) با پیام خواسته‌شده و لینک بازگشت به داشبورد.
  - مسیرهای `/opportunities` و `/departments` و آیتم‌های منو (دپارتمان‌ها با برچسب «به‌زودی»).
  - ریدایرکت `/unauthorized`، برند `PRODUCT_NAME`، دکمه «تأیید تحویل» و صفحه `/search` (از مرحله قبل در worktree).

### اولویت ۹ — ذخیره پاسخ تیکت پشتیبانی (تکمیل)
- **جدید در این مرحله:**
  - migration افزایشی `20261216130000_add_support_ticket_reply` (اجرا نشده): افزودن `reply`، `repliedAt` و `repliedById` به‌صورت nullable، FK با `ON DELETE SET NULL` و ایندکس؛ idempotent و بدون تغییر داده موجود.
  - `schema.prisma`: افزودن فیلدهای پاسخ و رابطه `repliedBy` به `SupportTicket`.
  - `admin.service.js`: `replyToSupportTicket` حالا متن پاسخ، `repliedAt` و `repliedById` را ذخیره و `repliedBy` را برمی‌گرداند. `listSupportTickets` هم `repliedBy` را با `fullName` برمی‌گرداند.
  - `frontend/src/pages/admin/Tickets.jsx`: نمایش `repliedAt` و پاسخ‌دهنده (`repliedBy`) در لیست و مودال پاسخ.
  - تست جدید `backend/tests/admin.ticket-reply.test.js` با ۴ تست (ذخیره پاسخ، وضعیت پیش‌فرض، رد پاسخ خالی، خروجی لیست با فیلدهای جدید).
  - مستندسازی ترتیب deploy بدون feature flag در `docs/MIGRATIONS.md`.
  - هیچ migration اجرا نشد و هیچ داده‌ای UPDATE/DELETE/INSERT نشد.

### اولویت ۸ — تست‌ها
- تست‌های جدید این مرحله:
  - `backend/tests/search.controller.test.js` (۲ تست)
  - `backend/tests/market.seller-products.test.js` (۹ تست)
  - `backend/tests/safety.migration-compat.test.js` (۲ تست)
  - `frontend/src/utils/search-status.test.js` (۲ تست)
  - `frontend/src/pages/__tests__/Search.degraded.test.jsx` (۱ تست)
  - `frontend/src/pages/SellerProducts.test.jsx` (۳ تست)
- تست‌های مرحله قبل که در worktree هستند: `market-listing-contract.test.js`، `schemas.test.js`، به‌روزرسانی `LoginForm.test.jsx`.

## تصمیم‌های معماری

### ۱. پاسخ ۵۰۳ جست‌وجو
- تصمیم: `200 + searchEnabled:false` + لاگ ساختاریافته + هدر `X-Search-Status: degraded`.
- دلیل: UX بهتر برای فرانت؛ مانیتورینگ از طریق لاگ حفظ می‌شود.
- شمارنده متریک وجود ندارد؛ با `TODO(observability)` علامت خورد.
- تصمیم **نیازمند اقدام مدیر:** اگر متریک اضافه شد، `search_engine_errors_total` را در همان نقطه افزایش دهید.

### ۲. Migration ایمنی
- تصمیم: ستون‌های جدا و nullable؛ migration فقط `ADD COLUMN IF NOT EXISTS` و `CREATE INDEX IF NOT EXISTS`.
- Migration نوشته شد ولی **اجرا نشد**. هیچ داده‌ای دستکاری نمی‌شود.
- Feature flag `SAFETY_METADATA_ENABLED` برای deploy بدون downtime.
- Rollback plan در فایل migration مستند شد.
- **انحراف آگاهانه / نیازمند تصمیم مدیر:** درخواست، افزودن ستون `reviewedBy` با FK بود، اما جدول از قبل `reviewedById` (مورد استفاده کد بازبینی) و `reviewNote` دارد. برای جلوگیری از دو ستون موازی برای یک مفهوم، `reviewedById` حفظ شد و ستون `reviewedBy` جداگانه اضافه نشد. همچنین `reviewNote` و `reviewedById` با `IF NOT EXISTS` تکرار شدند (no-op). ایندکس `SafetyMessage_status_createdAt_idx` از قبل وجود دارد و `IF NOT EXISTS` آن no-op است. اگر مدیر بخواهد `reviewedBy` جداگانه اضافه شود، باید تصمیم و migration جداگانه گرفته شود.

### ۳. CRUD فروشنده
- Soft delete برای حفظ تاریخچه سفارش‌های قدیمی؛ ابتدا `isActive=false` + `INACTIVE`، و بعد از migration + `SELLER_PRODUCTS_SOFT_DELETE_ENABLED=true` ستون `deletedAt` هم پر می‌شود.
- Authorization بر اساس مالکیت یا عضویت فروشگاه تأییدشده (Role enum فقط USER/ADMIN/SUPER_ADMIN دارد؛ نقش SELLER وجود ندارد).
- محصول متعلق به فروشگاه دیگر قابل حذف نیست (403 FORBIDDEN).
- کد محصول در create به‌صورت خودکار با پیشوند `SEL-` تولید می‌شود.

### ۴. Opportunities / Departments
- Opportunities **واقعی** پیاده شد چون API موجود است.
- Departments به‌صورت placeholder شفاف پیاده شد چون API بک‌اند ندارد.

### ۵. ذخیره پاسخ تیکت پشتیبانی
- `reply`، `repliedAt` و `repliedById` nullable اضافه شدند تا داده‌های قبلی دست‌نخورده بمانند.
- `repliedById` با `ON DELETE SET NULL` تعریف شد تا حذف کاربر ادمین، متن پاسخ و زمان آن را از بین نبرد.
- بدون feature flag است؛ ترتیب deploy (اول migration، بعد بک‌اند، بعد فرانت) در `docs/MIGRATIONS.md` مستند شد.

## فایل‌های جدید و تغییر یافته (برای commit دستی)

### جدید در این مرحله
**بک‌اند / migration / تست**
- `backend/prisma/migrations/20261216120000_add_safety_message_metadata/migration.sql` (اجرا نشده)
- `backend/prisma/migrations/20261216121000_add_market_product_deleted_at/migration.sql` (اجرا نشده)
- `backend/prisma/migrations/20261216130000_add_support_ticket_reply/migration.sql` (اجرا نشده)
- `backend/src/modules/market/market.seller-products.validators.js`
- `backend/src/modules/market/market.seller-products.service.js`
- `backend/src/modules/market/market.seller-products.controller.js`
- `backend/src/modules/market/market.seller-products.routes.js`
- `backend/tests/search.controller.test.js`
- `backend/tests/market.seller-products.test.js`
- `backend/tests/safety.migration-compat.test.js`
- `backend/tests/admin.ticket-reply.test.js`

**فرانت‌اند**
- `frontend/src/pages/SellerProducts.jsx`
- `frontend/src/pages/SellerProducts.test.jsx`
- `frontend/src/services/market-seller-products.service.js`
- `frontend/src/pages/Opportunities.jsx`
- `frontend/src/pages/Departments.jsx`
- `frontend/src/services/market-opportunities.service.js`
- `frontend/src/utils/search-status.js`
- `frontend/src/utils/search-status.test.js`
- `frontend/src/pages/__tests__/Search.degraded.test.jsx`

**مستندات**
- `docs/API-CONVENTIONS.md`
- `docs/MIGRATIONS.md`
- `docs/WEB-COMPLETION-REPORT.md` (همین فایل)

### تغییر یافته در این مرحله
- `backend/prisma/schema.prisma` (افزودن `location` و `videoUrl` به SafetyMessage؛ `deletedAt` به MarketProduct)
- `backend/prisma/seed.js` (بلوک رکورد تست جدید SafetyMessage، محافظت‌شده با پرچم؛ اجرا نشد)
- `backend/src/modules/search/search.controller.js`
- `backend/src/services/safety.service.js`
- `backend/src/validators/safety.validator.js`
- `backend/src/middlewares/rateLimit.middleware.js`
- `backend/src/modules/market/market.routes.js`
- `frontend/src/components/layout/DashboardLayout.jsx`
- `frontend/src/routes/AppRoutes.jsx`
- `frontend/src/pages/Standards.jsx` (untracked از قبل)
- `frontend/src/pages/Search.jsx` (untracked از قبل)
- `frontend/src/pages/Safety.jsx` (untracked از قبل)
- `frontend/src/pages/admin/SafetyMessages.jsx`
- `frontend/src/services/safety.service.js` (untracked از قبل)

### تغییر یافته / untracked از مراحل قبل که هنوز در worktree هستند

**تغییر یافته (modified):**
`backend/prisma/schema.prisma`، `backend/src/modules/market/market.reports.routes.js`، `market.seller-orders.routes.js`، `market.seller-orders.service.js`، `market.service.js`، `market.stores.routes.js`، `backend/src/routes/admin.routes.js`، `backend/src/routes/safety.routes.js`، `backend/src/services/admin.service.js`، `frontend/src/components/auth/LoginForm.jsx`، `LoginForm.test.jsx`، `ProtectedRoute.jsx`، `frontend/src/components/layout/AdminLayout.jsx`، `DashboardLayout.jsx`، `frontend/src/context/AuthContext.jsx`، `frontend/src/pages/Dashboard.jsx`، `Login.jsx`، `Register.jsx`، `StoreFiles.jsx`، `frontend/src/pages/admin/MarketStores.jsx`، `Tickets.jsx`، `frontend/src/routes/AppRoutes.jsx`، `frontend/src/services/market.service.js`، `frontend/src/utils/api.js`، `schemas.js`، `frontend/vite.config.js`.

**Untracked (به‌جز موارد جدید بالا):**
`backend/src/modules/market/market.store-files.service.js`،
`backend/tests/market-listing-contract.test.js`،
`frontend/src/components/common/PageState.jsx`،
`frontend/src/features/technical-tools/` (ToolPanels.jsx، data/، engine/، registry.js)،
`frontend/src/pages/BillPayment.jsx`، `Market.jsx`، `MarketCart.jsx`، `MarketOrders.jsx`، `MarketPaymentResult.jsx`، `MarketProduct.jsx`، `Notebook.jsx`، `Notifications.jsx`، `ProjectDetail.jsx`، `Projects.jsx`، `Safety.jsx`، `Search.jsx`، `SellerApply.jsx`، `Settings.jsx`، `Standards.jsx`، `Subscription.jsx`، `TechnicalTools.jsx`، `ToolDetail.jsx`، `ToolHistory.jsx`،
`frontend/src/services/calculation-history.service.js`، `market-buyer.service.js`، `notebook.service.js`، `notifications.service.js`، `projects.service.js`، `safety.service.js`، `standards.service.js`، `subscription.service.js`،
`frontend/src/utils/schemas.test.js`.

**فایل‌های جدید مراحل قبل:** `market.store-files.service.js`، `market-listing-contract.test.js`، `schemas.test.js`.

## پیشنهاد پیام commit (برای commit دستی توسط مالک پروژه)

> هیچ‌کدام از این commitها توسط ایجنت انجام نشده است. ترتیب پیشنهادی:

1. **گروه ۱ — قرارداد API**
   - فایل‌ها: `frontend/src/pages/MarketProduct.jsx` (اگر در گروه خرید است)، `backend/src/modules/market/market.service.js`، `backend/tests/market-listing-contract.test.js`
   - پیام: `fix(market): include listing id and minOrderQuantity in public listing payload`
2. **گروه ۲ — APIهای فروشنده و فروشگاه**
   - فایل‌ها: `market.seller-orders.routes.js`، `market.seller-orders.service.js`، `market.stores.routes.js`، `market.store-files.service.js`، `market.routes.js` (بخش seller products را می‌توان در گروه ۷ گذاشت)
   - پیام: `feat(market): add seller orders and store file/import-history endpoints`
3. **گروه ۳ — APIهای ادمین**
   - فایل‌ها: `market.reports.routes.js`، `admin.service.js`، `admin.routes.js`
   - پیام: `feat(admin): add dashboard stats and financial report endpoints`
4. **گروه ۴ — ورود موبایلی**
   - فایل‌ها: `LoginForm.jsx`، `LoginForm.test.jsx`، `schemas.js`، `schemas.test.js`، `AuthContext.jsx`، `api.js`
   - پیام: `feat(auth): allow phone number or email login on web`
5. **گروه ۵ — ایمنی + migration**
   - فایل‌ها: `safety.routes.js`، `safety.controller.js` (بدون تغییر)، `safety.service.js`، `safety.validator.js`، `user.controller.js` (بدون تغییر)، `backend/prisma/migrations/20261216120000_add_safety_message_metadata/`، `schema.prisma` (بخش SafetyMessage و MarketProduct را می‌توان جدا کرد)، `seed.js`، `Safety.jsx`، `admin/SafetyMessages.jsx`، `frontend/src/services/safety.service.js`، `docs/MIGRATIONS.md`
   - پیام: `feat(safety): persist review metadata with feature flag and additive migration`
6. **گروه ۶ — جست‌وجو**
   - فایل‌ها: `search.controller.js`، `search.controller.test.js`، `frontend/src/utils/search-status.js`، `search-status.test.js`، `Standards.jsx`، `Search.jsx`، `Search.degraded.test.jsx`، `docs/API-CONVENTIONS.md`
   - پیام: `feat(search): log degraded engine errors and expose X-Search-Status header`
7. **گروه ۷ — CRUD فروشنده**
   - فایل‌ها: `market.seller-products.*`، migration `20261216121000_add_market_product_deleted_at`، `schema.prisma` (بخش MarketProduct)، `rateLimit.middleware.js`، `market.routes.js`، `market.seller-products.test.js`، `SellerProducts.jsx`، `SellerProducts.test.jsx`، `market-seller-products.service.js`، `AppRoutes.jsx`، `DashboardLayout.jsx`
   - پیام: `feat(market): add seller product CRUD with soft delete and pagination`
8. **گروه ۸ — Opportunities / Departments**
   - فایل‌ها: `Opportunities.jsx`، `Departments.jsx`، `market-opportunities.service.js`، `AppRoutes.jsx`، `DashboardLayout.jsx`
   - پیام: `feat(web): add opportunities page and departments placeholder`
9. **گروه ۹ — اولویت ۷ از قبل انجام‌شده**
   - فایل‌ها: `ProtectedRoute.jsx`، `Home.jsx` (بدون تغییر)، `Login.jsx`، `Register.jsx`، `MarketOrders.jsx`، `market-buyer.service.js`، `market.service.js` (اصلاح مسیر مدرک)، `Search.jsx`، `AppRoutes.jsx`، `DashboardLayout.jsx`
   - پیام: `fix(web): polish routes, branding, delivery confirmation and document search`

> چون برخی فایل‌ها (مثل `market.routes.js`، `AppRoutes.jsx`، `DashboardLayout.jsx`، `schema.prisma`) در چند گروه مشترک‌اند، برای commit گروهی دستی می‌توانید از `git add -p` استفاده کنید یا هر فایل را در گروه اصلی‌اش کامل commit کنید.

## موارد باز (نیازمند اقدام مدیر)

- [ ] اجرای migration ایمنی (`20261216120000_add_safety_message_metadata`) در پنجره استقرار.
- [ ] تنظیم `SAFETY_METADATA_ENABLED=true` بعد از اجرای migration ایمنی.
- [ ] اجرای migration `deletedAt` محصولات فروشنده (`20261216121000_add_market_product_deleted_at`) در پنجره استقرار.
- [ ] تنظیم `SELLER_PRODUCTS_SOFT_DELETE_ENABLED=true` بعد از اجرای migration محصولات.
- [ ] تصمیم درباره درخواست ستون `reviewedBy` جداگانه در حالی که `reviewedById` موجود است (در این پیاده‌سازی `reviewedById` حفظ شد).
- [ ] افزودن متریک `search_engine_errors_total` (`TODO(observability)`) وقتی سیستم متریک اضافه شد.
- [ ] اتصال واقعی `departments` وقتی API بک‌اند آماده شد (فعلاً placeholder).
- [ ] تست زنده E2E در محیط با PostgreSQL + S3 + OpenSearch (در این محیط در دسترس نبودند).
- [ ] رفع مقدار `PORT` نامعتبر در `.env` محلی که باعث fail شدن دو تست قدیمی `cron-lease` و `payment-reconcile` هنگام اجرای `npm test` بدون override می‌شود (فایل `.env` تغییر داده نشد).
- [ ] بررسی `MarketProduct`/`MarketListing` با Prisma Client بازتولیدشده پس از اجرای migrationها.

## تست‌های اجرا شده

- **Unit / Backend:** `PORT=3000 NODE_ENV=test npm test` در `backend` → **182/182 پاس** (شامل ۲ تست جدید جست‌وجو، ۹ تست محصولات فروشنده، ۲ تست سازگاری migration ایمنی).
  - توجه: `npm test` بدون override در این محیط به‌دلیل `PORT` نامعتبر در `.env` محلی، دو تست از قبل موجود (`cron-lease` و `payment-reconcile`) را fail کرد؛ با `PORT=3000 NODE_ENV=test` همه پاس شدند.
- **Unit / Frontend:** `npm test` در `frontend` → **73/73 پاس** در ۱۶ فایل (شامل تست صفحه محصولات فروشنده، پیام degraded جست‌وجو، و helper وضعیت جست‌وجو).
- **Contract:** `backend/tests/market-listing-contract.test.js` → پاس (۲/۲).
- **Build:** `npm run build` در `frontend` → موفق.
- **Schema:** `npx prisma validate` → معتبر.
- **E2E / live:** اجرا نشد (بدون PostgreSQL/S3/OpenSearch و بدون migration).
- **UI مرورگری:** مشاهده نشد؛ صحت فقط از طریق تست‌های کامپوننت و build بررسی شد.

## ریسک‌ها و محدودیت‌ها

- `DeletedAt` و `location`/`videoUrl` تا قبل از اجرای migration و فعال‌کردن feature flagها در select/write استفاده نمی‌شوند؛ اما پس از اجرای migration باید پرچم‌ها true شوند و در غیر این صورت داده‌های جدید در آن ستون‌ها ذخیره/نمایش داده نمی‌شوند.
- Prisma Client پس از تغییر schema باید در پنجره استقرار بازتولید شود (`prisma generate`)؛ در این محیط اجرا نشد چون migration/DB در دسترس نبود.
- `reviewedBy` درخواستی با `reviewedById` موجود ادغام شد؛ اگر مدیر ستون جدا بخواهد، migration جدید لازم است.
- API محصولات فروشنده بر اساس یک فروشگاه تأییدشده اول کاربر کار می‌کند (مدل فعلی چند فروشگاه برای یک کاربر را پشتیبانی نمی‌کند).
- صفحه Opportunities به APIهای موجود وابسته است؛ در صورت خطای شبکه پیام خطا نشان می‌دهد. Departments عمداً placeholder است.
- تست‌ها با mock دیتابیس اجرا شدند؛ رفتار واقعی Prisma/PostgreSQL و open search بررسی نشد.
- هیچ commit/push/stage انجام نشد؛ کارگر روی worktree فعلی است و برخی فایل‌های untracked از قبل نیز بخشی از تغییرات وب هستند.
