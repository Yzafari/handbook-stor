import { useEffect, useState } from 'react';

export default function AdminSellers() {
  const [items] = useState([]);
  useEffect(() => {}, []);
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">بررسی درخواست‌های فروشنده</h1>
      <p className="text-sm text-slate-500">تعداد: {items.length}</p>
    </div>
  );
}