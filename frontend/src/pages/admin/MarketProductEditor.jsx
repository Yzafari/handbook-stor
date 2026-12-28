import { useCallback, useEffect, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { getErrorMessage } from '../../utils/api.js';
import api from '../../utils/api.js';

const TOKEN = () => localStorage.getItem('token') || '';

export default function MarketProductEditor() {
  const [products, setProducts] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState({ name: '', brand: '', description: '', categoryId: '', image: '' });
  const [imageFile, setImageFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/v1/market/admin/products', { headers: { Authorization: `Bearer ${TOKEN()}` } });
      setProducts(res.data?.data?.items || res.data?.items || []);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selectProduct = (p) => {
    setSelectedId(p.id);
    setForm({
      name: p.name || '',
      brand: p.brand || '',
      description: p.description || '',
      categoryId: p.categoryId || '',
      image: p.imageUrl || p.image || '',
    });
    setImageFile(null);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = { name: form.name, brand: form.brand, description: form.description, categoryId: form.categoryId || null };
      if (selectedId) {
        await api.put(`/v1/market/admin/products/${selectedId}`, payload, { headers: { Authorization: `Bearer ${TOKEN()}` } });
      } else {
        const res = await api.post('/v1/market/admin/products', payload, { headers: { Authorization: `Bearer ${TOKEN()}` } });
        const created = res.data?.data || res.data;
        if (created?.id) setSelectedId(created.id);
      }
      if (imageFile && selectedId) {
        const fd = new FormData();
        fd.append('image', imageFile);
        await api.post(`/v1/market/admin/products/${selectedId}/image`, fd, { headers: { Authorization: `Bearer ${TOKEN()}` } });
      }
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'ذخیره ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const uploadPreview = imageFile ? URL.createObjectURL(imageFile) : (form.image || '');

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-black text-slate-900 dark:text-white">مدیریت محصولات فروشگاه</h1>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 font-bold">محصولات</h2>
          <button type="button" onClick={() => { setSelectedId(''); setForm({ name: '', brand: '', description: '', categoryId: '', image: '' }); setImageFile(null); }} className="mb-3 rounded-lg border px-3 py-1.5 text-xs">محصول جدید</button>
          {loading ? <p className="text-sm text-slate-500">در حال بارگذاری...</p> : (
            <ul className="space-y-2 max-h-[60vh] overflow-auto">
              {products.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => selectProduct(p)} className={`w-full rounded-lg border px-3 py-2 text-right text-sm ${selectedId === p.id ? 'border-violet-500 bg-violet-50' : 'border-slate-200'}`}>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <h2 className="mb-3 font-bold">ویرایش محصول</h2>
          <div className="space-y-3">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="نام کالا" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="برند" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="توضیحات" className="w-full rounded-xl border px-3 py-2 text-sm" rows={4} />
            <input value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} placeholder="شناسه دسته‌بندی" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <div className="flex items-center gap-3">
              {uploadPreview && <img src={uploadPreview} alt="پیش‌نمایش" className="h-24 w-24 object-contain rounded-xl border" onError={(e) => { e.currentTarget.src = '/photos/placeholder.png'; }} />}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
            </div>
            <Button type="button" loading={saving} onClick={save}>ذخیره تغییرات</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
