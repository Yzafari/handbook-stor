import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { mockPayOrder, getMyOrder } from '../../services/market-buyer.service.js';

export default function OrderPay() {
  const { id } = useParams();
  const nav = useNavigate();
  const [order, setOrder] = useState(null);
  const [err, setErr] = useState('');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    getMyOrder(id).then(setOrder).catch(() => setErr('خطا در دریافت سفارش.'));
  }, [id]);

  async function payMock() {
    setPaying(true); setErr('');
    try {
      const res = await mockPayOrder(id);
      nav(`/market/orders/${id}/invoice`, { replace: true });
      if (res?.paymentReference) setErr('');
    } catch (e) {
      setErr(e?.response?.data?.message || 'پرداخت ناموفق بود.');
    } finally {
      setPaying(false);
    }
  }

  if (!order) return <div className="p-6">در حال بارگذاری...</div>;
  return (
    <div className="market-shell p-6 max-w-xl mx-auto">
      <h1 className="text-white text-xl font-bold mb-4">پرداخت سفارش {order.code}</h1>
      <div className="market-card p-4">
        <div>مبلغ نهایی: <span className="market-price">{Number(order.grandTotal || order.totalAmount || order.itemsSubtotal || 0).toLocaleString('fa-IR')} تومان</span></div>
      </div>
      {err && <div className="text-rose-400 mt-3">{err}</div>}
      <button onClick={payMock} disabled={paying} className="market-btn-primary mt-4 w-full">
        {paying ? 'در حال پردازش...' : 'پرداخت موفق (شبیه‌سازی)'}
      </button>
      <button onClick={() => nav('/market/cart')} className="mt-2 w-full text-sm text-[#8A9BB0]">بازگشت</button>
    </div>
  );
}