import { useEffect, useState } from 'react';

export default function UserTransactions() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    fetch('/api/v1/market/user/transactions', { headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` } })
      .then((r) => r.json())
      .then((d) => setItems(d?.data?.items ?? []))
      .catch(() => setItems([]));
  }, []);
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">تراکنش‌های من</h1>
      <ul className="space-y-2">
        {items.map((t) => (
          <li key={t.id}>{t.type} - {t.amount}</li>
        ))}
      </ul>
    </div>
  );
}