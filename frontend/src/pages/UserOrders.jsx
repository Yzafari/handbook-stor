import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function UserOrders() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    fetch('/api/v1/market/user/orders', { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } })
      .then((r) => r.json())
      .then((d) => setItems(d?.data?.items ?? []))
      .catch(() => setItems([]));
  }, []);
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">سفارش‌های من</h1>
      <ul className="space-y-2">
        {items.map((o) => (
          <li key={o.id}>
            <Link to={`/user/orders/${o.id}`}>{o.code}</Link> - {o.status}
          </li>
        ))}
      </ul>
    </div>
  );
}