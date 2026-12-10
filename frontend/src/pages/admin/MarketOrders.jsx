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

  return (
    <div dir="rtl" className="p-6">
      <h1 className="text-2xl font-bold text-gray-800">مدیریت سفارشات</h1>
      <div className="mt-4 overflow-x-auto rounded-lg bg-white shadow">
        {isLoading ? (
          <p className="p-6 text-center text-gray-500">در حال بارگذاری...</p>
        ) : orders.length === 0 ? (
          <p className="p-6 text-center text-gray-500">سفارشی یافت نشد.</p>
        ) : (
          <table className="min-w-full text-right text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-4 py-3 font-medium">شماره سفارش</th>
                <th className="px-4 py-3 font-medium">شماره موبایل خریدار</th>
                <th className="px-4 py-3 font-medium">تاریخ</th>
                <th className="px-4 py-3 font-medium">وضعیت</th>
                <th className="px-4 py-3 font-medium">مبلغ کل</th>
                <th className="px-4 py-3 font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {orders.map((order) => (
                <tr key={order.id ?? order.orderNumber}>
                  <td className="px-4 py-3">{order.orderNumber}</td>
                  <td className="px-4 py-3">{order.buyerPhone}</td>
                  <td className="px-4 py-3">{formatJalaliDate(order.createdAt)}</td>
                  <td className="px-4 py-3">{getOrderStatusLabel(order.status)}</td>
                  <td className="px-4 py-3">{order.grandTotal}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleOpenDetails(order.id)}
                      className="rounded-md bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
                    >
                      جزئیات
                    </button>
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
    </div>
  );
}
