import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../hooks/useToast.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';
import { fetchSellerOrders, shipSellerOrder } from '../services/market.service.js';

const STATUS_OPTIONS = [
  ['', 'همه وضعیت‌ها'],
  ['PENDING', 'در انتظار'],
  ['PAID', 'پرداخت‌شده'],
  ['SHIPPED', 'ارسال‌شده'],
  ['DELIVERED', 'تحویل‌شده'],
  ['CANCELLED', 'لغوشده'],
];

const TABLE_HEADERS = ['شماره سفارش', 'خریدار', 'تاریخ ثبت', 'وضعیت', 'عملیات'];

const STATUS_LABELS = {
  PENDING: 'در انتظار',
  CONFIRMED: 'تأییدشده',
  PROCESSING: 'در حال آماده‌سازی',
  PAID: 'پرداخت‌شده',
  SHIPPED: 'ارسال‌شده',
  DELIVERED: 'تحویل‌شده',
  CANCELLED: 'لغوشده',
};

const SHIPPABLE_STATUSES = ['CONFIRMED', 'PROCESSING'];

export default function SellerOrders() {
  const { showToast } = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [shippingId, setShippingId] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchSellerOrders();
      setOrders(items);
    } catch (error) {
      showToast(getErrorMessage(error, 'دریافت سفارش‌ها ناموفق بود'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleShip = async (order) => {
    const input = window.prompt('کد رهگیری مرسوله را وارد کنید:');
    const trackingCode = input?.trim();
    if (!trackingCode) return;

    setShippingId(order.id);
    try {
      await shipSellerOrder(order.id, trackingCode);
      showToast('سفارش با موفقیت ارسال شد.', 'success');
      await loadOrders();
    } catch (error) {
      showToast(getErrorMessage(error, 'ثبت ارسال سفارش ناموفق بود'), 'error');
    } finally {
      setShippingId(null);
    }
  };

  const filteredOrders = useMemo(
    () => (status ? orders.filter((order) => order.status === status) : orders),
    [orders, status]
  );

  const renderBody = () => {
    if (loading) {
      return (
        <tr>
          <td colSpan={TABLE_HEADERS.length} className="px-4 py-10 text-center text-sm text-gray-500">
            در حال بارگذاری...
          </td>
        </tr>
      );
    }

    if (filteredOrders.length === 0) {
      return (
        <tr>
          <td colSpan={TABLE_HEADERS.length} className="px-4 py-10 text-center text-sm text-gray-500">
            سفارشی یافت نشد.
          </td>
        </tr>
      );
    }

    return filteredOrders.map((order) => (
      <tr key={order.id} className="border-t border-gray-100">
        <td className="px-4 py-3 text-sm text-gray-800">{order.orderNumber}</td>
        <td className="px-4 py-3 text-sm text-gray-800">{order.buyerName || order.buyerPhone || '—'}</td>
        <td className="px-4 py-3 text-sm text-gray-600">{formatJalaliDate(order.createdAt)}</td>
        <td className="px-4 py-3 text-sm text-gray-800">{STATUS_LABELS[order.status] ?? order.status}</td>
        <td className="px-4 py-3 text-sm">
          {SHIPPABLE_STATUSES.includes(order.status) && (
            <button
              type="button"
              disabled={shippingId === order.id}
              onClick={() => void handleShip(order)}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              ارسال کالا
            </button>
          )}
        </td>
      </tr>
    ));
  };

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold text-gray-900">سفارشهای فروشگاه من</h1>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"
        >
          {STATUS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full text-right">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>
              {TABLE_HEADERS.map((header) => (
                <th key={header} className="px-4 py-3 font-semibold">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{renderBody()}</tbody>
        </table>
      </div>
    </div>
  );
}
