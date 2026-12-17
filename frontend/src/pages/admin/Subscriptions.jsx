import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Gift,
  RefreshCw,
  Search,
  X
} from 'lucide-react';
import {
  activatePaidSubscription,
  cancelAdminSubscription,
  extendAdminSubscription,
  fetchAdminPlans,
  fetchAdminSubscription,
  fetchAdminSubscriptions,
  grantGiftSubscription,
  resumeAdminSubscription,
  suspendAdminSubscription,
  updateAdminSubscriptionDates
} from '../../services/admin.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, formatToman, toPersianDigits } from '../../utils/format.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../../components/ui/Button.jsx';

const PAGE_SIZE = 10;

const STATUS_LABELS = {
  ACTIVE: 'فعال',
  EXPIRED: 'منقضی',
  SUSPENDED: 'معلق',
  CANCELED: 'لغو شده'
};

function normalizeList(response) {
  const items = response?.items ?? response?.data?.items ?? (Array.isArray(response) ? response : []);
  const meta = response?.meta ?? response?.data?.meta ?? {};
  return {
    items: Array.isArray(items) ? items : [],
    meta: {
      page: Number(meta.page ?? 1),
      total: Number(meta.total ?? items.length),
      totalPages: Number(meta.totalPages ?? Math.max(1, Math.ceil(Number(meta.total ?? items.length) / PAGE_SIZE)))
    }
  };
}

function statusClass(status) {
  if (status === 'ACTIVE') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
  if (status === 'SUSPENDED') return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
  if (status === 'CANCELED') return 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300';
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
}

function toTehranInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

function inputToIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatAuditAction(action) {
  const labels = {
    ADMIN_GIFT_SUBSCRIPTION_GRANTED: 'هدیه اشتراک',
    ADMIN_SUBSCRIPTION_CODE_CHANGED: 'تغییر شناسه اشتراک',
    ADMIN_SUBSCRIPTION_EXTENDED: 'تمدید اشتراک',
    ADMIN_SUBSCRIPTION_DATES_CHANGED: 'تغییر تاریخ‌ها',
    ADMIN_SUBSCRIPTION_SUSPENDED: 'تعلیق اشتراک',
    ADMIN_SUBSCRIPTION_RESUMED: 'فعال‌سازی مجدد',
    ADMIN_SUBSCRIPTION_CANCELED: 'لغو اشتراک',
    ADMIN_SUBSCRIPTION_ACTIVATED_FROM_PAYMENT: 'فعال‌سازی از پرداخت',
    SUBSCRIPTION_EXPIRED: 'انقضای خودکار'
  };
  return labels[action] ?? action;
}

function SubscriptionDrawer({ detail, loading, onClose, onReload }) {
  const toast = useToast();
  const [extendDays, setExtendDays] = useState('30');
  const [startInput, setStartInput] = useState('');
  const [expiryInput, setExpiryInput] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');

  const subscription = detail?.subscription;
  const isGift = subscription?.isGift;
  const payments = detail?.payments ?? [];
  const eligiblePayments = detail?.eligiblePayments ?? [];
  const auditLogs = detail?.auditLogs ?? [];
  const notifications = detail?.notifications ?? [];

  useEffect(() => {
    if (!subscription) return;
    setStartInput(toTehranInput(subscription.startDate));
    setExpiryInput(toTehranInput(subscription.expiresAt ?? subscription.endsAt));
  }, [subscription?.id]);

  const run = async (key, fn, successMessage) => {
    setBusy(key);
    try {
      await fn();
      toast.success(successMessage);
      await onReload?.();
    } catch (error) {
      toast.error(getErrorMessage(error, 'عملیات اشتراک انجام نشد.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/40" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="subscription-detail-title"
        dir="rtl"
        className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7"
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 id="subscription-detail-title" className="text-lg font-black text-slate-900 dark:text-white">
              جزئیات اشتراک
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تمدید، تغییر تاریخ، تعلیق، لغو، پرداخت‌ها و تاریخچه تغییرات
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="size-5" />
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            <div className="h-48 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : !subscription ? (
          <p className="py-10 text-center text-sm text-slate-500">اطلاعات اشتراک در دسترس نیست.</p>
        ) : (
          <div className="space-y-5">
            <section className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-slate-900 dark:text-white">
                  {subscription.user?.fullName || subscription.user?.name || 'کاربر'}
                  {isGift && (
                    <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                      اشتراک هدیه
                    </span>
                  )}
                </p>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(subscription.status)}`}>
                  {STATUS_LABELS[subscription.status] ?? subscription.status}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-slate-500">شماره همراه</dt><dd dir="ltr" className="font-medium text-slate-800 dark:text-slate-100">{subscription.user?.phoneNumber || '—'}</dd></div>
                <div><dt className="text-xs text-slate-500">شناسه اشتراک</dt><dd dir="ltr" className="font-medium text-slate-800 dark:text-slate-100">{subscription.subscriptionCode || '—'}</dd></div>
                <div><dt className="text-xs text-slate-500">پلن</dt><dd className="font-medium text-slate-800 dark:text-slate-100">{subscription.plan?.name || '—'}</dd></div>
                <div><dt className="text-xs text-slate-500">نوع</dt><dd className="font-medium text-slate-800 dark:text-slate-100">{isGift ? 'هدیه' : 'خرید'}</dd></div>
                <div><dt className="text-xs text-slate-500">شروع</dt><dd className="font-medium text-slate-800 dark:text-slate-100">{formatJalaliDate(subscription.startDate, { hour: '2-digit', minute: '2-digit' })}</dd></div>
                <div><dt className="text-xs text-slate-500">دقیقاً پایان</dt><dd className="font-medium text-slate-800 dark:text-slate-100">{formatJalaliDate(subscription.expiresAt, { hour: '2-digit', minute: '2-digit' })}</dd></div>
              </dl>
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">تمدید و افزایش مدت</h3>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs text-slate-500">
                  مدت (روز)
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={extendDays}
                    onChange={(event) => setExtendDays(event.target.value)}
                    className="mt-1 block w-24 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <Button
                  variant="primary"
                  disabled={busy === 'extend' || !Number.isInteger(Number(extendDays)) || Number(extendDays) < 1}
                  onClick={() => run('extend', () => extendAdminSubscription(subscription.id, { durationDays: Number(extendDays) }), 'اشتراک تمدید شد.')}
                >
                  {busy === 'extend' ? 'در حال تمدید...' : 'تمدید از تاریخ پایان فعلی'}
                </Button>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">تغییر تاریخ شروع و پایان</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-slate-500">
                  تاریخ شروع (تهران)
                  <input
                    type="datetime-local"
                    value={startInput}
                    onChange={(event) => setStartInput(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="text-xs text-slate-500">
                  تاریخ پایان (تهران)
                  <input
                    type="datetime-local"
                    value={expiryInput}
                    onChange={(event) => setExpiryInput(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <Button
                className="mt-3"
                variant="secondary"
                disabled={busy === 'dates'}
                onClick={() => run('dates', () => updateAdminSubscriptionDates(subscription.id, {
                  startDate: inputToIso(startInput),
                  expiresAt: inputToIso(expiryInput)
                }), 'تاریخ‌های اشتراک تغییر کرد.')}
              >
                {busy === 'dates' ? 'در حال ذخیره...' : 'ذخیره تاریخ‌ها'}
              </Button>
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">تعلیق / فعال‌سازی / لغو</h3>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="دلیل (اختیاری، در تاریخچه ثبت می‌شود)"
                className="mb-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap gap-2">
                {subscription.status === 'ACTIVE' && (
                  <Button variant="secondary" disabled={busy === 'suspend'} onClick={() => run('suspend', () => suspendAdminSubscription(subscription.id, { reason }), 'اشتراک معلق شد.')}>
                    تعلیق
                  </Button>
                )}
                {subscription.status === 'SUSPENDED' && (
                  <Button variant="secondary" disabled={busy === 'resume'} onClick={() => run('resume', () => resumeAdminSubscription(subscription.id, { reason }), 'اشتراک فعال شد.')}>
                    فعال‌سازی مجدد
                  </Button>
                )}
                {subscription.status !== 'CANCELED' && (
                  <Button variant="primary" disabled={busy === 'cancel'} onClick={() => {
                    if (!window.confirm('اشتراک لغو شود؟')) return;
                    run('cancel', () => cancelAdminSubscription(subscription.id, { reason }), 'اشتراک لغو شد.');
                  }}>
                    لغو اشتراک
                  </Button>
                )}
              </div>
            </section>

            {eligiblePayments.length > 0 && (
              <section className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">پرداخت‌های تأییدشده بدون اشتراک</h3>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">فعال‌سازی فقط برای پرداخت موفق و تأییدشده مجاز است.</p>
                <div className="space-y-2">
                  {eligiblePayments.map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 text-xs dark:bg-slate-900">
                      <span>{payment.planName || 'پرداخت'} · {formatToman(payment.amountToman)} · {formatJalaliDate(payment.verifiedAt ?? payment.createdAt, { hour: '2-digit', minute: '2-digit' })}</span>
                      <Button variant="primary" className="text-xs" disabled={busy === `pay-${payment.id}`} onClick={() => run(`pay-${payment.id}`, () => activatePaidSubscription(payment.id), 'اشتراک از پرداخت فعال شد.')}>
                        فعال‌سازی
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">پرداخت‌ها</h3>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500">پرداختی ثبت نشده است.</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800">
                      <span>{payment.planName || 'پرداخت'} · {formatToman(payment.amountToman)}</span>
                      <span className="text-slate-500">{payment.status} · {formatJalaliDate(payment.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">اعلان‌های این اشتراک</h3>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">اعلانی برای این اشتراک ثبت نشده است.</p>
              ) : (
                <div className="space-y-2">
                  {notifications.map((notice) => (
                    <div key={notice.id} className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{notice.title}</p>
                      <p className="mt-1 text-slate-500">{notice.body}</p>
                      <p className="mt-1 text-[11px] text-slate-400">{formatJalaliDate(notice.createdAt, { hour: '2-digit', minute: '2-digit' })}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">تاریخچه تغییرات</h3>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">تغییری ثبت نشده است.</p>
              ) : (
                <div className="space-y-2">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{formatAuditAction(log.action)}</p>
                      <p className="mt-1 text-slate-500">
                        {log.userEmail || 'سیستم'} · {formatJalaliDate(log.createdAt, { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}

export default function Subscriptions() {
  const { hasRole } = useAuth();
  const isSuperAdmin = hasRole('SUPER_ADMIN');
  const toast = useToast();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 350);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [plans, setPlans] = useState([]);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftUserId, setGiftUserId] = useState('');
  const [giftPlanId, setGiftPlanId] = useState('');
  const [giftDays, setGiftDays] = useState('30');
  const [giftBusy, setGiftBusy] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loadList = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    try {
      const response = await fetchAdminSubscriptions({
        page,
        limit: PAGE_SIZE,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(statusFilter ? { status: statusFilter } : {})
      });
      if (!mountedRef.current) return;
      const normalized = normalizeList(response);
      setRows(normalized.items);
      setMeta(normalized.meta);
    } catch (error) {
      if (mountedRef.current) toast.error(getErrorMessage(error, 'دریافت فهرست اشتراک‌ها انجام نشد.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, isSuperAdmin, toast]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { setPage(1); }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    fetchAdminPlans()
      .then((items) => {
        const list = Array.isArray(items) ? items : [];
        if (!mountedRef.current) return;
        setPlans(list);
        setGiftPlanId((current) => current || list.find((plan) => plan.isActive !== false)?.id || list[0]?.id || '');
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    setDetailLoading(true);
    try {
      const data = await fetchAdminSubscription(id);
      if (mountedRef.current) setDetail(data);
    } catch (error) {
      toast.error(getErrorMessage(error, 'دریافت جزئیات اشتراک انجام نشد.'));
    } finally {
      if (mountedRef.current) setDetailLoading(false);
    }
  }, [toast]);

  const openDetail = (id) => {
    setSelectedId(id);
    setDetail(null);
    loadDetail(id);
  };

  const submitGift = async () => {
    if (!giftUserId.trim()) {
      toast.warning('شناسه کاربر را وارد کنید.');
      return;
    }
    setGiftBusy(true);
    try {
      await grantGiftSubscription({
        userId: giftUserId.trim(),
        ...(giftPlanId ? { planId: giftPlanId } : {}),
        durationDays: Number(giftDays)
      });
      toast.success('اشتراک هدیه فعال شد.');
      setGiftOpen(false);
      setGiftUserId('');
      await loadList();
    } catch (error) {
      toast.error(getErrorMessage(error, 'فعال‌سازی اشتراک هدیه ناموفق بود.'));
    } finally {
      setGiftBusy(false);
    }
  };

  const pageNumbers = useMemo(() => {
    const totalPages = Math.max(1, meta.totalPages);
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    return Array.from({ length: Math.min(5, totalPages) }, (_, index) => start + index);
  }, [page, meta.totalPages]);

  if (!isSuperAdmin) {
    return (
      <main dir="rtl" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        مدیریت اشتراک‌ها فقط برای مدیر ارشد در دسترس است.
      </main>
    );
  }

  return (
    <main dir="rtl" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <CalendarClock className="size-6" /> مدیریت اشتراک‌ها
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            مشاهده اشتراک‌های فعال و منقضی، جست‌وجو با موبایل یا شناسه اشتراک، تمدید، تغییر تاریخ، تعلیق و لغو
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setGiftOpen((value) => !value)}>
            <Gift className="size-4" /> اشتراک هدیه
          </Button>
          <Button variant="outline" loading={loading} onClick={loadList}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
        </div>
      </header>

      {giftOpen && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="mb-3 text-sm font-bold text-slate-900 dark:text-white">فعال‌سازی اشتراک هدیه بدون پرداخت</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-500">
              شناسه کاربر
              <input
                dir="ltr"
                value={giftUserId}
                onChange={(event) => setGiftUserId(event.target.value)}
                placeholder="user id"
                className="mt-1 block w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="text-xs text-slate-500">
              پلن
              <select
                value={giftPlanId}
                onChange={(event) => setGiftPlanId(event.target.value)}
                className="mt-1 block rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>{plan.name}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-500">
              مدت (روز)
              <input
                type="number"
                min={1}
                max={3650}
                value={giftDays}
                onChange={(event) => setGiftDays(event.target.value)}
                className="mt-1 block w-24 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <Button variant="primary" disabled={giftBusy || !Number.isInteger(Number(giftDays)) || Number(giftDays) < 1} onClick={submitGift}>
              {giftBusy ? 'در حال ثبت...' : 'فعال‌سازی'}
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="relative block">
            <span className="sr-only">جست‌وجوی اشتراک</span>
            <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="جست‌وجو با شماره موبایل یا شناسه اشتراک"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pe-10 ps-3 text-sm text-slate-800 outline-none transition focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
          <label>
            <span className="sr-only">فیلتر وضعیت</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">همه وضعیت‌ها</option>
              <option value="active">فعال</option>
              <option value="expired">منقضی</option>
              <option value="suspended">معلق</option>
              <option value="canceled">لغو شده</option>
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="font-bold text-slate-900 dark:text-white">فهرست اشتراک‌ها</h2>
          <span className="text-xs text-slate-500">{toPersianDigits(meta.total)} اشتراک</span>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">اشتراکی با این مشخصات پیدا نشد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">کاربر</th>
                  <th className="px-5 py-3 font-semibold">موبایل</th>
                  <th className="px-5 py-3 font-semibold">شناسه اشتراک</th>
                  <th className="px-5 py-3 font-semibold">پلن / نوع</th>
                  <th className="px-5 py-3 font-semibold">وضعیت</th>
                  <th className="px-5 py-3 font-semibold">پایان (تهران)</th>
                  <th className="px-5 py-3 font-semibold">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((row) => (
                  <tr key={row.id} className="text-slate-700 dark:text-slate-200">
                    <td className="px-5 py-3">
                      <p className="font-semibold">{row.user?.fullName || row.user?.name || '—'}</p>
                      <p className="text-xs text-slate-500">{row.user?.email || ''}</p>
                    </td>
                    <td dir="ltr" className="whitespace-nowrap px-5 py-3 text-xs">{row.user?.phoneNumber || '—'}</td>
                    <td dir="ltr" className="whitespace-nowrap px-5 py-3 font-mono text-xs">{row.subscriptionCode || '—'}</td>
                    <td className="px-5 py-3 text-xs">
                      {row.plan?.name || '—'}
                      {row.isGift && <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">هدیه</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(row.status)}`}>
                        {STATUS_LABELS[row.status] ?? row.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {formatJalaliDate(row.expiresAt ?? row.endsAt, { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-5 py-3">
                      <Button variant="secondary" className="text-xs" onClick={() => openDetail(row.id)}>
                        مدیریت
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <footer className="flex items-center justify-between border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          <span className="text-xs text-slate-500">صفحه {toPersianDigits(page)} از {toPersianDigits(Math.max(1, meta.totalPages))}</span>
          <nav className="flex items-center gap-1" aria-label="صفحه‌بندی اشتراک‌ها">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-slate-200 p-2 disabled:opacity-30 dark:border-slate-700">
              <ChevronRight className="size-4" />
            </button>
            {pageNumbers.map((number) => (
              <button key={number} type="button" onClick={() => setPage(number)} className={`min-w-9 rounded-lg px-3 py-2 text-xs font-semibold ${page === number ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                {toPersianDigits(number)}
              </button>
            ))}
            <button type="button" disabled={page >= meta.totalPages || loading} onClick={() => setPage((value) => Math.min(meta.totalPages, value + 1))} className="rounded-lg border border-slate-200 p-2 disabled:opacity-30 dark:border-slate-700">
              <ChevronLeft className="size-4" />
            </button>
          </nav>
        </footer>
      </section>

      {selectedId && (
        <SubscriptionDrawer
          detail={detail}
          loading={detailLoading}
          onClose={() => { setSelectedId(null); setDetail(null); }}
          onReload={async () => {
            await loadDetail(selectedId);
            await loadList();
          }}
        />
      )}
    </main>
  );
}
