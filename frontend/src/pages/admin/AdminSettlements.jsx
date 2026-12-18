import { useEffect, useState } from 'react';

const TABS = ['PENDING', 'APPROVED', 'PAID', 'CANCELLED'];

export default function AdminSettlements() {
  const [tab, setTab] = useState('PENDING');
  const [items, setItems] = useState([]);
  const token = localStorage.getItem('token') || '';

  const load = async () => {
    const res = await fetch(`/api/v1/market/admin/settlements?status=${tab}`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    setItems(json?.data?.items || json?.items || []);
  };

  useEffect(() => { void load(); }, [tab]);

  const approve = async (id) => {
    await fetch(`/api/v1/market/admin/settlements/${id}/approve`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    await load();
  };

  const cancel = async (id) => {
    const reason = prompt('Reason (min 10 chars)') || '';
    await fetch(`/api/v1/market/admin/settlements/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    await load();
  };

  const markPaid = async (id) => {
    const paymentRef = prompt('Payment ref (min 4 chars)') || '';
    await fetch(`/api/v1/market/admin/settlements/${id}/mark-paid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ paymentRef }),
    });
    await load();
  };

  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">تسویه‌ها</h1>
      <div className="flex gap-2">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={tab === t ? 'font-bold' : ''}>{t}</button>)}
      </div>
      <table className="min-w-full text-sm">
        <thead><tr><th>فروشنده</th><th>سفارش</th><th>خالص</th><th>وضعیت</th><th>عملیات</th></tr></thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id}>
              <td>{s.sellerName}</td>
              <td>{s.orderId}</td>
              <td>{s.netAmount}</td>
              <td>{s.status}</td>
              <td>
                {s.status === 'PENDING' && <button onClick={() => approve(s.id)}>تایید</button>}
                {s.status === 'PENDING' && <button onClick={() => cancel(s.id)}>لغو</button>}
                {s.status === 'APPROVED' && <button onClick={() => markPaid(s.id)}>پرداخت</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}