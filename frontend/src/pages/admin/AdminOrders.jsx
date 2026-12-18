import { useEffect, useState } from 'react';

const STATUSES = ['AWAITING_SUPPORT', 'AWAITING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'REFUND_REQUESTED', 'REFUNDED', 'RETURN_REQUESTED', 'RETURNED'];

export default function AdminOrders() {
  const [status, setStatus] = useState('');
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [allowed, setAllowed] = useState([]);
  const [note, setNote] = useState('');
  const token = localStorage.getItem('token') || '';

  const load = async () => {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`/api/v1/market/admin/orders${q}`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    setItems(json?.data?.items || json?.items || []);
  };

  useEffect(() => { void load(); }, [status]);

  const openDetail = async (order) => {
    setSelected(order);
    const res = await fetch(`/api/v1/market/admin/orders/${order.id}`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    const detail = json?.data || json;
    setSelected(detail);
    // fetch status history
    const hRes = await fetch(`/api/v1/market/admin/orders/${order.id}/status-history`, { headers: { Authorization: `Bearer ${token}` } });
    const hJson = await hRes.json();
    setHistory(hJson?.data?.items || hJson?.items || []);
    // allowed from state machine client-side approximation
    setAllowed([]);
  };

  const transition = async (to) => {
    if (!selected) return;
    const res = await fetch(`/api/v1/market/admin/orders/${selected.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status: to, note }),
    });
    if (!res.ok) {
      const json = await res.json();
      alert(json?.message || 'Transition failed');
      if (json?.allowed) setAllowed(json.allowed);
      return;
    }
    await openDetail(selected);
    await load();
  };

  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">سفارش‌ها</h1>
      <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border p-2">
        <option value="">همه</option>
        {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <table className="min-w-full text-sm">
        <thead><tr><th>کد</th><th>وضعیت</th><th>عملیات</th></tr></thead>
        <tbody>
          {items.map((o) => (
            <tr key={o.id}>
              <td>{o.code}</td>
              <td>{o.status}</td>
              <td><button onClick={() => openDetail(o)}>جزئیات</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {selected && (
        <div className="rounded border p-4">
          <p>{selected.code} - {selected.status}</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            {allowed.length === 0 && ['PAID','PROCESSING','SHIPPED','DELIVERED','COMPLETED','CANCELLED'].map((s) => (
              <button key={s} onClick={() => transition(s)}>{s}</button>
            ))}
          </div>
          <ul>
            {history.map((h) => <li key={h.id}>{h.fromStatus} → {h.toStatus}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}