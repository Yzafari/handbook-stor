import { useState, useEffect, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { useToast } from '../../hooks/useToast.js';
import { getErrorMessage } from '../../utils/api.js';
import {
  fetchAdminOrders,
  fetchAdminOrder,
  setAdminOrderShipping,
  rejectAdminOrder
} from '../../services/order.service.js';
import { formatJalaliDate } from '../../utils/format.js';

const ORDER_STATUS_LABELS = {
  AWAITING_SUPPORT: 'در انتظار بررسی',
  AWAITING_PAYMENT: 'در انتظار پرداخت',
  PAID: 'پرداخت شده',
  PROCESSING: 'در حال پردازش',
  SHIPPED: 'ارسال شده',
  DELIVERED: 'تحویل داده شده',
  COMPLETED: 'تکمیل شده',
  CANCELLED: 'لغو شده',
  REJECTED: 'رد شده',
  REFUNDED: 'بازپرداخت شده'
};

function getOrderStatusLabel(status) {
  return ORDER_STATUS_LABELS[status] ?? status ?? '—';
}

export default function MarketOrders() {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [shippingInput, setShippingInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [isShippingOpen, setIsShippingOpen] = useState(false);
  const [shippingOrder, setShippingOrder] = useState(null);
  const [shippingValue, setShippingValue] = useState('');
  const [isShippingSaving, setIsShippingSaving] = useState(false);
  const { showToast } = useToast();

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await fetchAdminOrders();
      setOrders(result?.items ?? []);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleOpenDetails(id) {
    setIsDetailOpen(true);
    setIsDetailLoading(true);
    setSelectedOrder(null);
    try {
      const order = await fetchAdminOrder(id);
      setSelectedOrder(order);
      setShippingInput(String(order?.shippingTotal ?? 0));
    } catch (error) {
      showToast(getErrorMessage(error), 'error');
      setIsDetailOpen(false);
    } finally {
      setIsDetailLoading(false);
    }
  }

  function handleCloseDetails() {
    setIsDetailOpen(false);
  }

  async function handleRejectOrder() {
    if (!selectedOrder) return;
    const reason = window.prompt(
      'دلیل رد سفارش را وارد کنید (حداقل ۳ نویسه):',
      ''
    );
    if (reason === null) return;
    if (reason.trim().length < 3) {
      showToast('دلیل رد باید حداقل ۳ نویسه باشد.', 'error');
      return;
    }

    setIsRejecting(true);
    try {
      await rejectAdminOrder(selectedOrder.id, reason.trim());
      showToast('سفارش رد شد و موجودی رزروشده آزاد شد.', 'success');
      handleCloseDetails();
      await loadOrders();
    } catch (error) {
      showToast(getErrorMessage(error), 'error');
    } finally {
      setIsRejecting(false);
    }
  }

  async function handleSaveShipping() {
    const shippingTotal = Number(shippingInput);
    if (
      !selectedOrder ||
      shippingInput === '' ||
      !Number.isFinite(shippingTotal) ||
      shippingTotal < 0
    ) {
      showToast('هزینه ارسال نامعتبر است.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      await setAdminOrderShipping(selectedOrder.id, { shippingTotal });
      showToast('هزینه ارسال ثبت شد.', 'success');
      await loadOrders();
    } catch (error) {
      showToast(getErrorMessage(error), 'error');
    } finally {
      setIsSaving(false);
    }
  }

  function handleOpenShipping(order) {
    setShippingOrder(order);
    setShippingValue(String(order?.shippingTotal ?? 0));
    setIsShippingOpen(true);
  }

  function handleCloseShipping() {
    setIsShippingOpen(false);
    setShippingOrder(null);
    setShippingValue('');
  }

  async function handleShippingSubmit(event) {
    event.preventDefault();
    if (!shippingOrder) return;

    const shippingTotal = Number(shippingValue);
    if (
      shippingValue === '' ||
      !Number.isFinite(shippingTotal) ||
      shippingTotal < 0
    ) {
      showToast('هزینه ارسال نامعتبر است.', 'error');
      return;
    }

    setIsShippingSaving(true);
    try {
      await setAdminOrderShipping(shippingOrder.id, { shippingTotal });
      showToast('هزینه ارسال ثبت شد.', 'success');
      handleCloseShipping();
      await loadOrders();
    } catch (error) {
      showToast(getErrorMessage(error), 'error');
    } finally {
      setIsShippingSaving(false);
    }
  }

  return (
    <div dir="rtl" className="p-6">
      <h1 className="text-2xl font-bold text-gray-800">مدیریت سفارشات</h1>
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 shadow-lg shadow-black/40">
        {isLoading ? (
          <p className="p-6 text-center text-slate-400">در حال بارگذاری...</p>
        ) : orders.length === 0 ? (
          <p className="p-6 text-center text-slate-400">سفارشی یافت نشد.</p>
        ) : (
          <table className="min-w-full text-right text-sm text-slate-200">
            <thead className="bg-slate-950/60 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">شماره سفارش</th>
                <th className="px-4 py-3 font-semibold">شماره موبایل خریدار</th>
                <th className="px-4 py-3 font-semibold">تاریخ</th>
                <th className="px-4 py-3 font-semibold">وضعیت</th>
                <th className="px-4 py-3 font-semibold">مبلغ کل</th>
                <th className="px-4 py-3 text-left font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {orders.map((order) => (
                <tr
                  key={order.id ?? order.orderNumber}
                  className="transition-colors hover:bg-slate-800/50"
                >
                  <td className="px-4 py-3 font-medium text-slate-100">{order.orderNumber}</td>
                  <td className="px-4 py-3 text-slate-300">{order.buyerPhone}</td>
                  <td className="px-4 py-3 text-slate-400">{formatJalaliDate(order.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-inset ring-slate-700">
                      {getOrderStatusLabel(order.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-100">{order.grandTotal}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDetails(order.id)}
                        className="rounded-md bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                      >
                        جزئیات
                      </button>
                      {order.status === 'AWAITING_SUPPORT' && (
                        <button
                          type="button"
                          onClick={() => handleOpenShipping(order)}
                          className="rounded-md bg-gray-600 px-3 py-1 text-white hover:bg-gray-700"
                        >
                          Set Shipping
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={isDetailOpen} onClose={handleCloseDetails} title="جزئیات سفارش">
        {isDetailLoading ? (
          <p className="p-6 text-center text-gray-500">در حال بارگذاری...</p>
        ) : selectedOrder ? (
          <div className="space-y-4 text-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-right">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">کالا</th>
                    <th className="px-3 py-2 font-medium">تعداد</th>
                    <th className="px-3 py-2 font-medium">قیمت واحد</th>
                    <th className="px-3 py-2 font-medium">جمع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(selectedOrder.items ?? []).map((item, index) => (
                    <tr key={item.id ?? index}>
                      <td className="px-3 py-2">{item.title ?? item.productName}</td>
                      <td className="px-3 py-2">{item.quantity}</td>
                      <td className="px-3 py-2">{item.unitPrice}</td>
                      <td className="px-3 py-2">{item.lineTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 border-t pt-4 text-gray-700">
              <p>جمع کالاها: {selectedOrder.subtotal}</p>
              <p>هزینه ارسال: {selectedOrder.shippingTotal}</p>
              <p className="font-bold">مبلغ کل: {selectedOrder.grandTotal}</p>
            </div>

            <div className="flex items-end gap-3 border-t pt-4">
              <label className="flex flex-col gap-1">
                <span className="text-gray-600">هزینه ارسال (تومان)</span>
                <input
                  type="number"
                  min="0"
                  value={shippingInput}
                  onChange={(event) => setShippingInput(event.target.value)}
                  className="rounded-md border border-gray-300 px-3 py-2"
                />
              </label>
              <button
                type="button"
                onClick={handleSaveShipping}
                disabled={isSaving}
                className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                ثبت هزینه ارسال
              </button>

              {selectedOrder.status === 'AWAITING_SUPPORT' && (
                <button
                  type="button"
                  onClick={handleRejectOrder}
                  disabled={isRejecting}
                  className="rounded-md bg-red-600 px-4 py-2 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isRejecting ? 'در حال رد سفارش...' : 'رد سفارش'}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={isShippingOpen}
        onClose={handleCloseShipping}
        title="ثبت هزینه ارسال"
        className="!border-slate-800 !bg-slate-900 !text-slate-100"
      >
        <form onSubmit={handleShippingSubmit} className="space-y-5 text-sm">
          <p className="rounded-lg bg-slate-950/60 px-3 py-2 text-slate-400">
            شماره سفارش:{' '}
            <span className="font-medium text-slate-100">
              {shippingOrder?.orderNumber}
            </span>
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-slate-400">هزینه ارسال (تومان)</span>
            <input
              type="number"
              min="0"
              value={shippingValue}
              onChange={(event) => setShippingValue(event.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </label>
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isShippingSaving}
              className="rounded-lg bg-sky-500 px-4 py-2 font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:opacity-50"
            >
              ثبت هزینه ارسال
            </button>
            <button
              type="button"
              onClick={handleCloseShipping}
              className="rounded-lg border border-slate-700 bg-transparent px-4 py-2 text-slate-300 transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
            >
              انصراف
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
