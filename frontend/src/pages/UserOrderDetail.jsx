import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

export default function UserOrderDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [tracking, setTracking] = useState(null);
  const token = localStorage.getItem('token') || '';

  useEffect(() => {
    fetch(`/api/v1/market/user/orders/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setOrder(d?.data ?? null))
      .catch(() => setOrder(null));
    fetch(`/api/v1/market/user/orders/${id}/tracking`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setTracking(d?.data ?? null))
      .catch(() => setTracking(null));
  }, [id]);

  if (!order) return <div>در حال بارگذاری...</div>;
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">{order.code}</h1>
      <p>{order.status}</p>
      <div className="rounded border p-3">
        <h2 className="font-bold">رهگیری</h2>
        {tracking?.trackingCode ? (
          <>
            <p>کد رهگیری: {tracking.trackingCode}</p>
            <p>شرکت: {tracking.carrier}</p>
            <p>ارسال: {tracking.shippedAt}</p>
          </>
        ) : (
          <p>هنوز ارسال نشده</p>
        )}
      </div>
    </div>
  );
}