import { useEffect, useState } from 'react';

const FILTERS = [
  { key: 'all', label: 'همه' },
  { key: 'featured', label: 'فقط پیشنهادی' },
  { key: 'promoted', label: 'فقط تبلیغاتی' },
];

export default function AdminProducts() {
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ totalPages: 1 });
  const token = localStorage.getItem('token') || '';

  const params = () => {
    const p = new URLSearchParams({ page: String(page), limit: '20' });
    if (filter === 'featured') p.set('isFeatured', 'true');
    if (filter === 'promoted') p.set('isPromoted', 'true');
    return p.toString();
  };

  const load = async () => {
    const res = await fetch(`/api/v1/market/admin/products?${params()}`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    setItems(json?.data?.items || json?.items || []);
    setMeta(json?.data || json?.meta || { totalPages: 1 });
  };

  useEffect(() => { void load(); }, [filter, page]);

  const toggle = async (product, field) => {
    const next = !product[field];
    setItems((prev) => prev.map((p) => (p.id === product.id ? { ...p, [field]: next } : p)));
    try {
      const res = await fetch(`/api/v1/market/admin/products/${product.id}/${field === 'isFeatured' ? 'featured' : 'promoted'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ [field]: next }),
      });
      if (!res.ok) throw new Error('failed');
    } catch {
      setItems((prev) => prev.map((p) => (p.id === product.id ? { ...p, [field]: product[field] } : p)));
    }
  };

  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-2xl font-black">محصولات</h1>
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => { setFilter(f.key); setPage(1); }} className={filter === f.key ? 'font-bold' : ''}>{f.label}</button>
        ))}
      </div>
      <table className="min-w-full text-sm">
        <thead><tr><th>نام</th><th>برند</th><th>قیمت</th><th>فروشگاه</th><th>Featured</th><th>Promoted</th></tr></thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.brand}</td>
              <td>{p.price ?? '—'}</td>
              <td>{p.ownerStore?.name || p.store?.name || '—'}</td>
              <td><input type="checkbox" checked={!!p.isFeatured} onChange={() => toggle(p, 'isFeatured')} /></td>
              <td><input type="checkbox" checked={!!p.isPromoted} onChange={() => toggle(p, 'isPromoted')} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2">
        <button disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>قبلی</button>
        <span>{page} / {meta.totalPages || 1}</span>
        <button disabled={page >= (meta.totalPages || 1)} onClick={() => setPage((x) => x + 1)}>بعدی</button>
      </div>
    </div>
  );
}