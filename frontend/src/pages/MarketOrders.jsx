import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, CreditCard, ReceiptText, RefreshCw, XCircle } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  cancelMyOrder,
  confirmSellerOrderDelivery,
  getMyOrder,
  listMyOrders,
  payMyOrder,
} from '../services/market-buyer.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';
import { formatMarketPrice } from './Market.jsx';

const STATUS_LABELS = {
  AWAITING_SUPPORT: 'در انتظار بررسی پشتیبانی',
  AWAITING_PAYMENT: 'در انتظار پرداخت',
  PAID: 'پرداخت‌شده',
  PROCESSING: 'در حال پردازش',
  SHIPPED: 'ارسال‌شده',
  DELIVERED: 'تحویل‌شده',
  COMPLETED: 'تکمیل‌شده',
  CANCELLED: 'لغوشده',
  REJECTED: 'ردشده',
  REFUNDED: 'بازپرداخت‌شده',
};

const STATUS_STYLES = {
  AWAITING_SUPPORT: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  AWAITING_PAYMENT: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  PAID: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  SHIPPED: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
  DELIVERED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  CANCELLED: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  REJECTED: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
};

export default function MarketOrders() {
  const toast = useToast();
  const [scope, setScope] = useState('active');
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [details, setDetails] = useState({});
  const [detailLoadingId, setDetailLoadingId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [deliveryBusyId, setDeliveryBusyId] = useState(null);

  const load = useCallback(async (nextScope = scope, nextPage = page) => {
    setLoading(true);
    setError('');
    try {
      const data = await listMyOrders(nextScope, nextPage, 20);
      setOrders(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت سفارش‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [scope, page]);

  useEffect(() => {
    load(scope, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, page]);

  const toggleDetails = async (order) => {
    if (expandedId === order.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(order.id);
    if (details[order.id]) return;
    setDetailLoadingId(order.id);
    try {
      const data = await getMyOrder(order.id);
      setDetails((current) => ({ ...current, [order.id]: data }));
    } catch (err) {
      toast.error(getErrorMessage(err, 'دریافت جزئیات سفارش ناموفق بود.'));
    } finally {
      setDetailLoadingId(null);
    }
  };

  const refresh = async () => {
    await load(scope, page);
    if (expandedId) {
      try {
        const data = await getMyOrder(expandedId);
        setDetails((current) => ({ ...current, [expandedId]: data }));
      } catch {
        // Ignore; the main list already shows fresh data.
      }
    }
  };

  const handleCancel = async (order) => {
    if (!window.confirm(`سفارش ${order.orderNumber} لغو شود؟`)) return;
    setBusyId(order.id);
    try {
      await cancelMyOrder(order.id);
      toast.success('سفارش لغو شد.');
      await load(scope, page);
      setExpandedId(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'لغو سفارش ناموفق بود.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelivery = async (sellerOrder) => {
    if (!window.confirm(`تحویل سفارش ${sellerOrder.storeName} را تأیید می‌کنید؟`)) return;
    setDeliveryBusyId(sellerOrder.id);
    try {
      await confirmSellerOrderDelivery(sellerOrder.id);
      toast.success('تحویل سفارش تأیید شد.');
      await refresh();
    } catch (err) {
      toast.error(getErrorMessage(err, 'تأیید تحویل ناموفق بود.'));
    } finally {
      setDeliveryBusyId(null);
    }
  };

  const handlePay = async (order) => {
    setBusyId(order.id);
    try {
      const result = await payMyOrder(order.id);
      if (!result?.paymentUrl) throw new Error('لینک درگاه پرداخت از سرور دریافت نشد.');
      window.location.assign(result.paymentUrl);
    } catch (err) {
      toast.error(getErrorMessage(err, 'ایجاد پرداخت ناموفق بود.'));
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil((total || 0) / 20));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">سفارش‌های من</h1>
          <div className="mt-2 text-sm text-slate-600 dark:text-slate-300"><span>تماس با پشتیبانی: 08346524465</span></div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">پیگیری درخواست‌های خرید، پرداخت و لغو سفارش.</p>
        </div>
        <Button type="button" variant="outline" loading={loading} onClick={refresh}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      <div className="flex gap-2">
        {[['active', 'سفارش‌های جاری'], ['history', 'تاریخچه سفارش‌ها']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setScope(key); setPage(1); setExpandedId(null); }}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              scope === key ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت سفارش‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(scope, page)} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="سفارشی یافت نشد"
          description={scope === 'active' ? 'هنوز سفارش جاری ثبت نشده است.' : 'تاریخچه‌ای برای نمایش وجود ندارد.'}
          action={<Link to="/market" className="text-sm font-bold text-violet-600">رفتن به فروشگاه</Link>}
        />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const expanded = expandedId === order.id;
            const detail = details[order.id] || order;
            return (
              <article key={order.id} className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-slate-900 dark:text-white" dir="ltr">{order.orderNumber}</p>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLES[order.status] || 'bg-slate-100 text-slate-600'}`}>
                        {STATUS_LABELS[order.status] || order.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatJalaliDate(order.createdAt)} · {order.sellerOrders?.length || 0} فروشنده
                      {order.grandTotal !== null && order.grandTotal !== undefined && ` · مبلغ کل: ${formatMarketPrice({ amount: order.grandTotal, currency: order.currency, verified: true })}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleDetails(order)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />} جزئیات
                  </button>
                </div>

                {expanded && (
                  <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                    {detailLoadingId === order.id && !details[order.id] ? (
                      <p className="text-sm text-slate-500">در حال دریافت جزئیات...</p>
                    ) : (
                      <div className="space-y-4">
                        <div className="grid gap-3 text-sm sm:grid-cols-3">
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">جمع کالاها</p>
                            <p className="mt-0.5 font-bold text-slate-800 dark:text-slate-100">
                              {formatMarketPrice({ amount: detail.itemsSubtotal, currency: detail.currency, verified: true })}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">مالیات</p>
                            <p className="mt-0.5 font-bold text-slate-800 dark:text-slate-100">
                              {formatMarketPrice({ amount: detail.taxTotal, currency: detail.currency, verified: true })}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">هزینه ارسال</p>
                            <p className="mt-0.5 font-bold text-slate-800 dark:text-slate-100">
                              {detail.shippingTotal === null || detail.shippingTotal === undefined
                                ? 'در انتظار اعلام پشتیبانی'
                                : formatMarketPrice({ amount: detail.shippingTotal, currency: detail.currency, verified: true })}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                          <p>گیرنده: {detail.buyerPhone || '—'} · {[detail.shipProvince, detail.shipCity].filter(Boolean).join('، ')}</p>
                          <p>نشانی: {detail.shipAddress || '—'}</p>
                        </div>

                        <div className="space-y-3">
                          {(detail.sellerOrders || []).map((sellerOrder) => (
                            <div key={sellerOrder.id} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{sellerOrder.storeName} <span className="text-xs font-normal text-slate-500">({sellerOrder.storeCode})</span></p>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{STATUS_LABELS[sellerOrder.status] || sellerOrder.status}</span>
                                  {sellerOrder.status === 'SHIPPED' && (
                                    <Button
                                      type="button"
                                      className="text-xs"
                                      loading={deliveryBusyId === sellerOrder.id}
                                      onClick={() => handleConfirmDelivery(sellerOrder)}
                                    >
                                      تأیید تحویل
                                    </Button>
                                  )}
                                </div>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="min-w-full text-right text-sm">
                                  <thead className="text-xs text-slate-500 dark:text-slate-400">
                                    <tr>
                                      <th className="px-3 py-2 font-medium">کالا</th>
                                      <th className="px-3 py-2 font-medium">تعداد</th>
                                      <th className="px-3 py-2 font-medium">قیمت واحد</th>
                                      <th className="px-3 py-2 font-medium">جمع</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(sellerOrder.items || []).map((item, index) => (
                                      <tr key={index} className="border-t border-slate-100 dark:border-slate-800">
                                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{item.productName}</td>
                                        <td className="px-3 py-2">{toPersianDigits(item.quantity)}</td>
                                        <td className="px-3 py-2">{formatMarketPrice({ amount: item.unitPrice, currency: detail.currency, verified: true })}</td>
                                        <td className="px-3 py-2 font-semibold">{formatMarketPrice({ amount: item.lineSubtotal, currency: detail.currency, verified: true })}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {order.status === 'AWAITING_PAYMENT' && (
                            <Button type="button" loading={busyId === order.id} onClick={() => handlePay(order)}>
                              <CreditCard className="size-4" /> پرداخت سفارش
                            </Button>
                          )}
                          {order.status === 'AWAITING_SUPPORT' && (
                            <Button type="button" variant="outline" loading={busyId === order.id} onClick={() => handleCancel(order)}>
                              <XCircle className="size-4" /> لغو درخواست
                            </Button>
                          )}
                        </div>
                        {order.status === 'AWAITING_SUPPORT' && (
                          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                            درخواست شما در انتظار اعلام هزینه ارسال توسط پشتیبانی است. پس از تعیین هزینه، وضعیت به «در انتظار پرداخت» تغییر می‌کند.
                          </p>
                        )}
                        {order.status === 'AWAITING_PAYMENT' && (
                          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                            پرداخت از درگاه زرین‌پال انجام می‌شود و مستقل از پرداخت اشتراک است.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>صفحه قبل</Button>
              <span className="text-xs text-slate-500">صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}</span>
              <Button type="button" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>صفحه بعد</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
