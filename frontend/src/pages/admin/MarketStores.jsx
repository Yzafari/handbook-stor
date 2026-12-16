import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Store } from 'lucide-react';
import {
  downloadAdminStoreFile,
  fetchAdminMarketStore,
  fetchAdminMarketStores,
  fetchAdminStoreDocument,
  runAdminMarketStoreAction,
  setAdminMarketStorePriceMode,
  uploadAdminStoreFile
} from '../../services/market.service.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/useAuth.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../../utils/format.js';
import Button from '../../components/ui/Button';
import { Modal } from '../../components/common/Modal.jsx';
import Pagination from '../../components/common/Pagination.jsx';

const PAGE_SIZE = 20;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const IMPORT_STATUS_LABELS = {
  SUCCEEDED: 'موفق',
  PARTIAL: 'موفق با خطا',
  FAILED: 'ناموفق',
  RUNNING: 'در حال پردازش',
  SKIPPED: 'رد شده'
};
const STATUS_OPTIONS = [
  ['', 'همه وضعیت‌ها'],
  ['PENDING', 'در انتظار بررسی'],
  ['UNDER_REVIEW', 'در حال بررسی'],
  ['APPROVED', 'تأییدشده'],
  ['REJECTED', 'ردشده'],
  ['SUSPENDED', 'تعلیق‌شده'],
  ['RESTRICTED', 'محدودشده'],
  ['CLOSED', 'بسته‌شده']
];
const STATUS_LABELS = Object.fromEntries(STATUS_OPTIONS);

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  UNDER_REVIEW: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
  SUSPENDED: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300',
  RESTRICTED: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
  CLOSED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
};

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status] ?? STATUS_STYLES.PENDING}`}>
      {STATUS_LABELS[status] ?? status ?? 'نامشخص'}
    </span>
  );
}

export default function MarketStores() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const mountedRef = useRef(false);
  const requestSequence = useRef(0);
  const pendingRequestSequence = useRef(0);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({});
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [retryKey, setRetryKey] = useState(0);
  const [selectedStore, setSelectedStore] = useState(null);
  const [storeDetails, setStoreDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [reviewAction, setReviewAction] = useState(null);
  const [reviewReason, setReviewReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [priceMode, setPriceMode] = useState('');
  const [priceModeReason, setPriceModeReason] = useState('');
  const [priceModeLoading, setPriceModeLoading] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const detailsRequestSequence = useRef(0);
  const debouncedQuery = useDebounce(query, 400);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestSequence.current += 1;
      pendingRequestSequence.current += 1;
    };
  }, []);

  const loadStores = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError('');

    try {
      const result = await fetchAdminMarketStores({
        page,
        limit: PAGE_SIZE,
        status: status || undefined,
        q: debouncedQuery || undefined
      });

      if (!mountedRef.current || requestId !== requestSequence.current) return;
      setItems(result.items);
      setMeta(result.meta);
    } catch (requestError) {
      if (!mountedRef.current || requestId !== requestSequence.current) return;
      const message = getErrorMessage(requestError, 'دریافت فهرست فروشگاه‌ها ناموفق بود');
      setError(message);
      showToast(message, 'error');
    } finally {
      if (mountedRef.current && requestId === requestSequence.current) {
        setLoading(false);
      }
    }
  }, [debouncedQuery, page, showToast, status]);

  useEffect(() => {
    void loadStores();
  }, [loadStores, retryKey]);

  useEffect(() => {
    const requestId = ++pendingRequestSequence.current;

    fetchAdminMarketStores({ status: 'PENDING', limit: 1 })
      .then((result) => {
        if (!mountedRef.current || requestId !== pendingRequestSequence.current) return;
        setPendingCount(Number(result.meta?.total) || 0);
      })
      .catch((requestError) => {
        if (!mountedRef.current || requestId !== pendingRequestSequence.current) return;
        showToast(getErrorMessage(requestError, 'دریافت تعداد درخواست‌های در انتظار ناموفق بود'), 'error');
      });
  }, [retryKey, showToast]);

  const loadStoreDetails = useCallback(async (id) => {
    const requestId = ++detailsRequestSequence.current;
    setDetailsLoading(true);
    setDetailsError('');

    try {
      const result = await fetchAdminMarketStore(id);
      if (!mountedRef.current || requestId !== detailsRequestSequence.current) return;
      setStoreDetails(result);
      setPriceMode(result?.priceUpdateMode ?? result?.priceMode ?? '');
    } catch (requestError) {
      if (!mountedRef.current || requestId !== detailsRequestSequence.current) return;
      const message = getErrorMessage(requestError, 'دریافت جزئیات فروشگاه ناموفق بود');
      setDetailsError(message);
      showToast(message, 'error');
    } finally {
      if (mountedRef.current && requestId === detailsRequestSequence.current) {
        setDetailsLoading(false);
      }
    }
  }, [showToast]);

  const openReview = (item) => {
    setSelectedStore(item);
    setStoreDetails(null);
    setReviewAction(null);
    setReviewReason('');
    setPriceModeReason('');
    void loadStoreDetails(item.id);
  };

  const closeReview = () => {
    if (actionLoading || priceModeLoading) return;
    detailsRequestSequence.current += 1;
    setSelectedStore(null);
    setStoreDetails(null);
    setReviewAction(null);
  };

  const submitReviewAction = async () => {
    if (!selectedStore || !reviewAction || actionLoading) return;
    const reason = reviewReason.trim();
    if (reviewAction.required && reason.length < 3) {
      showToast('دلیل عملیات باید حداقل سه نویسه باشد.', 'error');
      return;
    }

    setActionLoading(true);
    try {
      await runAdminMarketStoreAction(
        selectedStore.id,
        reviewAction.action,
        reason || undefined
      );
      showToast(reviewAction.success, 'success');
      setReviewAction(null);
      setReviewReason('');
      await Promise.all([
        loadStores(),
        loadStoreDetails(selectedStore.id)
      ]);
    } catch (requestError) {
      showToast(getErrorMessage(requestError, 'انجام عملیات ناموفق بود'), 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const submitPriceMode = async () => {
    if (!selectedStore || priceModeLoading) return;
    const reason = priceModeReason.trim();
    if (!priceMode || reason.length < 3) {
      showToast('حالت قیمت و دلیل حداقل سه نویسه‌ای را وارد کنید.', 'error');
      return;
    }

    setPriceModeLoading(true);
    try {
      await setAdminMarketStorePriceMode(selectedStore.id, priceMode, reason);
      showToast('حالت به‌روزرسانی قیمت ثبت شد.', 'success');
      setPriceModeReason('');
      await Promise.all([
        loadStores(),
        loadStoreDetails(selectedStore.id)
      ]);
    } catch (requestError) {
      showToast(getErrorMessage(requestError, 'تغییر حالت قیمت ناموفق بود'), 'error');
    } finally {
      setPriceModeLoading(false);
    }
  };

  const downloadStoreFile = async () => {
    if (!selectedStore) return;

    try {
      const { blob, fileName } = await downloadAdminStoreFile(selectedStore.id);
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (requestError) {
      showToast(getErrorMessage(requestError, 'دریافت فایل فروشگاه ناموفق بود'), 'error');
    }
  };

  const uploadStoreFile = async () => {
    if (!selectedStore || uploadLoading) return;

    if (!uploadFile) {
      showToast('ابتدا یک فایل اکسل انتخاب کنید.', 'error');
      return;
    }

    if (!uploadFile.name.toLowerCase().endsWith('.xlsx')) {
      showToast('فقط فایل با پسوند xlsx مجاز است.', 'error');
      return;
    }

    if (uploadFile.size >= MAX_FILE_SIZE_BYTES) {
      showToast('حجم فایل باید کمتر از ۱۰ مگابایت باشد.', 'error');
      return;
    }

    setUploadLoading(true);
    try {
      const result = await uploadAdminStoreFile(selectedStore.id, uploadFile);
      const totals = result?.summary?.totals ?? result?.summary;
      const statusLabel = IMPORT_STATUS_LABELS[result?.status] ?? result?.status ?? 'نامشخص';
      showToast(
        `وضعیت: ${statusLabel} | تعداد خطاها: ${toPersianDigits(Number(result?.errorCount) || 0)} | ردیف‌های صحیح: ${toPersianDigits(Number(totals?.rowsOk) || 0)} | ردیف‌های دارای خطا: ${toPersianDigits(Number(totals?.rowsError) || 0)}`,
        'success'
      );
    } catch (requestError) {
      showToast(getErrorMessage(requestError, 'بارگذاری فایل فروشگاه ناموفق بود'), 'error');
    } finally {
      setUploadLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil((Number(meta.total) || 0) / PAGE_SIZE));

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">مدیریت فروشگاه‌ها</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            بررسی درخواست‌ها و مدیریت فروشگاه‌های بازار
            {user?.role ? ` · ${user.role === 'SUPER_ADMIN' ? 'مدیر ارشد' : 'مدیر'}` : ''}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <Store aria-hidden="true" className="size-4" />
          <span>در انتظار بررسی</span>
          <span className="rounded-full bg-white px-2 py-0.5 dark:bg-slate-900">
            {toPersianDigits(pendingCount)}
          </span>
        </div>
      </div>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-[1fr_220px]">
        <label className="relative">
          <span className="sr-only">جستجوی فروشگاه</span>
          <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="جستجو بر اساس نام، کد یا مالک فروشگاه..."
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </label>
        <label>
          <span className="sr-only">فیلتر وضعیت فروشگاه</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value || 'all'} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : error ? (
          <div className="p-12 text-center">
            <p role="alert" className="font-semibold text-red-600 dark:text-red-300">{error}</p>
            <Button className="mt-4" onClick={() => setRetryKey((current) => current + 1)}>
              تلاش دوباره
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Store className="mx-auto size-9 text-slate-300" aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">درخواستی یافت نشد</p>
            <Button variant="secondary" className="mt-4" onClick={() => setRetryKey((current) => current + 1)}>
              بارگذاری دوباره
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">کد</th>
                  <th className="px-4 py-3">نام فروشگاه</th>
                  <th className="px-4 py-3">مالک</th>
                  <th className="px-4 py-3">استان</th>
                  <th className="px-4 py-3">شهر</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تاریخ ثبت</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-4 font-mono text-xs text-slate-600 dark:text-slate-300">{item.code || '—'}</td>
                    <td className="px-4 py-4 font-bold text-slate-800 dark:text-slate-100">{item.name || '—'}</td>
                    <td className="px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                      <p>{item.owner?.fullName || item.owner?.name || '—'}</p>
                      <p className="mt-1" dir="ltr">{item.owner?.email || '—'}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">{item.province || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">{item.city || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-4"><StatusBadge status={item.status} /></td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">{formatJalaliDate(item.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <Button variant="secondary" onClick={() => openReview(item)}>
                        بررسی
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        )}
      </section>

      <Modal
        open={Boolean(selectedStore)}
        onClose={closeReview}
        title={reviewAction ? reviewAction.title : 'بررسی درخواست فروشگاه'}
        description={reviewAction ? 'برای ادامه، دلیل عملیات را وارد و تأیید کنید.' : 'جزئیات و عملیات مدیریتی فروشگاه'}
        className="max-w-2xl"
      >
        {selectedStore && (
          <div className="space-y-5">
            {detailsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            ) : detailsError ? (
              <div className="text-center">
                <p role="alert" className="text-sm text-red-600 dark:text-red-300">{detailsError}</p>
                <Button variant="secondary" className="mt-3" onClick={() => void loadStoreDetails(selectedStore.id)}>
                  تلاش دوباره
                </Button>
              </div>
            ) : reviewAction ? (
              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">دلیل عملیات{reviewAction.required ? ' (الزامی)' : ' (اختیاری)'}</span>
                  <textarea
                    value={reviewReason}
                    onChange={(event) => setReviewReason(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    disabled={actionLoading}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setReviewAction(null)} disabled={actionLoading}>بازگشت</Button>
                  <Button type="button" variant="danger" onClick={() => void submitReviewAction()} loading={actionLoading}>تأیید عملیات</Button>
                </div>
              </div>
            ) : (
              <>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {[
                    ['نام فروشگاه', storeDetails?.name ?? selectedStore.name],
                    ['کد فروشگاه', storeDetails?.code ?? selectedStore.code],
                    ['نام مدیر', storeDetails?.managerName ?? storeDetails?.owner?.fullName ?? storeDetails?.owner?.name ?? selectedStore.owner?.fullName ?? selectedStore.owner?.name],
                    ['شماره تماس', storeDetails?.managerPhone ?? storeDetails?.phone ?? storeDetails?.owner?.phone],
                    ['استان', storeDetails?.province ?? selectedStore.province],
                    ['شهر', storeDetails?.city ?? selectedStore.city],
                    ['نشانی', storeDetails?.address],
                    ['شماره مجوز', storeDetails?.licenseNumber ?? storeDetails?.licenseNo],
                    ['نرخ کمیسیون', storeDetails?.commissionRate == null ? null : `${toPersianDigits(storeDetails.commissionRate)}٪`],
                    ['حالت به‌روزرسانی قیمت', storeDetails?.priceUpdateMode ?? storeDetails?.priceMode],
                    ['یادداشت بررسی', storeDetails?.reviewNote]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                      <dd className="mt-1 break-words font-semibold text-slate-800 dark:text-slate-100">{value || '—'}</dd>
                    </div>
                  ))}
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60 sm:col-span-2">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">توضیحات</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-100">{storeDetails?.description || '—'}</dd>
                  </div>
                </dl>

                <section>
                  <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">مدارک فروشگاه</h3>
                  <div className="flex flex-wrap gap-2">
                    {(storeDetails?.documents ?? []).map((document, index) => {
                      const url = typeof document === 'string' ? document : document.url;
                      const label = typeof document === 'string' ? `مدرک ${index + 1}` : document.name || document.title || `مدرک ${index + 1}`;
                      let safeUrl = '';
                      try {
                        const parsedUrl = new URL(url);
                        if (parsedUrl.protocol === 'https:') safeUrl = parsedUrl.href;
                      } catch {
                        safeUrl = '';
                      }
                      const isStoreFile = /^uploads\/store-docs\/([^/]+)$/.test(url ?? '');

                      if (safeUrl) {
                        return (
                          <a key={`${safeUrl}-${index}`} href={safeUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50 dark:border-slate-700 dark:text-violet-300 dark:hover:bg-slate-800">
                            {label}
                          </a>
                        );
                      }

                      return isStoreFile ? (
                        <button
                          key={`store-file-${index}`}
                          type="button"
                          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50 dark:border-slate-700 dark:text-violet-300 dark:hover:bg-slate-800"
                          onClick={async () => {
                            const name = url.split('/').pop();
                            try {
                              const blob = await fetchAdminStoreDocument(storeDetails?.id ?? selectedStore.id, name);
                              const objectUrl = URL.createObjectURL(blob);
                              window.open(objectUrl, '_blank', 'noopener,noreferrer');
                              setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
                            } catch (requestError) {
                              showToast(getErrorMessage(requestError, 'دریافت مدرک فروشگاه ناموفق بود'), 'error');
                            }
                          }}
                        >
                          {document.title || label}
                        </button>
                      ) : (
                        <span key={index} className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">{label} · پیوند امن در دسترس نیست</span>
                      );
                    })}
                    {!(storeDetails?.documents?.length) && <p className="text-sm text-slate-500">مدرکی ثبت نشده است.</p>}
                  </div>
                </section>

                <section>
                  <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">سوابق ممیزی اخیر</h3>
                  <div className="space-y-2">
                    {(storeDetails?.auditEntries ?? storeDetails?.auditLogs ?? []).slice(0, 5).map((entry, index) => (
                      <div key={entry.id || index} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">{entry.action || 'عملیات ثبت‌شده'}{entry.actor?.fullName ? ` · ${entry.actor.fullName}` : ''}</p>
                        {entry.reason && <p className="mt-1 text-slate-600 dark:text-slate-300">{entry.reason}</p>}
                        <p className="mt-1 text-xs text-slate-500">{formatJalaliDate(entry.createdAt)}</p>
                      </div>
                    ))}
                    {!(storeDetails?.auditEntries?.length || storeDetails?.auditLogs?.length) && <p className="text-sm text-slate-500">سابقه ممیزی ثبت نشده است.</p>}
                  </div>
                </section>

                <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">حالت به‌روزرسانی قیمت</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select value={priceMode} onChange={(event) => setPriceMode(event.target.value)} disabled={priceModeLoading || actionLoading} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                      <option value="">انتخاب حالت</option>
                      <option value="SELLER_REQUEST">درخواست فروشنده</option>
                      <option value="PRICE_LOCKED">قیمت ثابت</option>
                      <option value="SUPPORT_MANAGED">مدیریت پشتیبانی</option>
                    </select>
                    <textarea value={priceModeReason} onChange={(event) => setPriceModeReason(event.target.value)} rows={2} maxLength={2000} disabled={priceModeLoading || actionLoading} placeholder="دلیل تغییر (الزامی)" className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                  </div>
                  <div className="flex justify-end">
                    <Button type="button" onClick={() => void submitPriceMode()} loading={priceModeLoading} disabled={actionLoading}>ثبت حالت قیمت</Button>
                  </div>
                </section>

                {selectedStore.status === 'APPROVED' && (
                  <div>
                    <h3>فایل اکسل فروشگاه</h3>
                    <Button variant="secondary" onClick={() => void downloadStoreFile()}>دریافت فایل</Button>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                      disabled={uploadLoading}
                      className="mt-2 block w-full text-sm"
                    />
                    <Button className="mt-2" onClick={() => void uploadStoreFile()} loading={uploadLoading} disabled={uploadLoading || !uploadFile}>بارگذاری و بررسی</Button>
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {['PENDING', 'UNDER_REVIEW'].includes(selectedStore.status) && (
                    <>
                      <Button disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'approve', title: 'تأیید فروشگاه', required: false, success: 'فروشگاه تأیید شد.' })}>تأیید</Button>
                      <Button variant="danger" disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'reject', title: 'رد درخواست فروشگاه', required: true, success: 'درخواست فروشگاه رد شد.' })}>رد درخواست</Button>
                      <Button variant="secondary" disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'request-correction', title: 'درخواست اصلاح اطلاعات', required: true, success: 'درخواست اصلاح اطلاعات ثبت شد.' })}>درخواست اصلاح</Button>
                    </>
                  )}
                  {selectedStore.status === 'APPROVED' && (
                    <>
                      <Button variant="secondary" disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'restrict', title: 'محدودسازی فروشگاه', required: true, success: 'فروشگاه محدود شد.' })}>محدودسازی</Button>
                      <Button variant="danger" disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'suspend', title: 'تعلیق فروشگاه', required: true, success: 'فروشگاه به حالت تعلیق درآمد.' })}>تعلیق</Button>
                    </>
                  )}
                  {['SUSPENDED', 'RESTRICTED'].includes(selectedStore.status) && (
                    <Button disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'reactivate', title: 'فعال‌سازی دوباره فروشگاه', required: true, success: 'فروشگاه دوباره فعال شد.' })}>فعال‌سازی دوباره</Button>
                  )}
                  {user?.role === 'SUPER_ADMIN' && ['APPROVED', 'SUSPENDED', 'RESTRICTED', 'REJECTED'].includes(selectedStore.status) && (
                    <Button variant="danger" disabled={actionLoading || priceModeLoading} onClick={() => setReviewAction({ action: 'close', title: 'بستن فروشگاه', required: true, success: 'فروشگاه بسته شد.' })}>بستن فروشگاه</Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
