import { useEffect, useState } from 'react';

export default function SellerSettlements() {
  const [items, setItems] = useState([]);
  const token = localStorage.getItem('token') || '';

  useEffect(() => {
    fetch('/api/v1/market/seller/settlements', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((j) => setItems(j?.data?.items || j?.items || []))
      .catch(() => setItems([]));
  }, []);

  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">تسویه‌های من</h1>
      <table className="min-w-full text-sm">
        <thead><tr><th>سفارش</th><th>ناخالص</th><th>کمیسیون</th><th>خالص</th><th>وضعیت</th></tr></thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id}>
              <td>{s.orderId}</td>
              <td>{s.grossAmount}</td>
              <td>{s.commissionAmount}</td>
              <td>{s.netAmount}</td>
              <td>{s.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}