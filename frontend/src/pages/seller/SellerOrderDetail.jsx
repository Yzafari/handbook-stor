import { useEffect, useState } from 'react';

export default function SellerOrderDetail() {
  const [order, setOrder] = useState(null);
  useEffect(() => {}, []);
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">جزئیات سفارش فروشنده</h1>
      {order && <p>{order.status}</p>}
    </div>
  );
}