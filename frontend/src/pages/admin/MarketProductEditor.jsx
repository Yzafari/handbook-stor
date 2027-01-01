import { useCallback, useEffect, useState } from 'react';
import Button from '../../components/ui/Button.jsx';
import { getErrorMessage } from '../../utils/api.js';
import api from '../../utils/api.js';

const TOKEN = () => localStorage.getItem('token') || '';
const authHeaders = () => ({ Authorization: `Bearer ${TOKEN()}` });

export default function MarketProductEditor() {
  const [products, setProducts] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [product, setProduct] = useState(null);
  const [form, setForm] = useState({ name: '', brand: '', description: '', categoryId: '', image: '', isActive: true });
  const [imageFile, setImageFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [stores, setStores] = useState([]);
  const [categories, setCategories] = useState([]);
  const [variantForm, setVariantForm] = useState({ modelCode: '', title: '' });
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [offerForm, setOfferForm] = useState({ id: '', storeId: '', price: '', stock: '', minOrderQuantity: '1', leadTimeDays: '', status: 'ACTIVE' });
  const [editingOfferId, setEditingOfferId] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/v1/market/admin/products', { headers: authHeaders() });
      const items = res.data?.data?.items || res.data?.items || [];
      setProducts(items);
      if (!selectedId && items.length) setSelectedId(items[0].id);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadProductDetail = useCallback(async (id) => {
    if (!id) { setProduct(null); return; }
    try {
      const res = await api.get(`/v1/market/admin/products/${id}`, { headers: authHeaders() });
      const p = res.data?.data || res.data;
      setProduct(p);
      setForm({
        name: p.name || '',
        brand: p.brand || '',
        description: p.description || '',
        categoryId: p.categoryId || '',
        image: p.imageUrl || p.image || '',
        isActive: p.isActive !== false,
      });
      setImageFile(null);
      const variants = p.variants || [];
      if (variants.length) setSelectedVariantId((prev) => (variants.some((v) => v.id === prev) ? prev : variants[0].id));
      else setSelectedVariantId('');
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصول ناموفق بود.'));
    }
  }, []);

  const loadStores = useCallback(async () => {
    try {
      const res = await api.get('/v1/market/admin/internal-stores', { headers: authHeaders() });
      setStores(res.data?.data || res.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت فروشگاه‌ها ناموفق بود.'));
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const res = await api.get('/v1/market/admin/categories', { headers: authHeaders() });
      setCategories(res.data?.data || res.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت دسته‌بندی‌ها ناموفق بود.'));
    }
  }, []);

  useEffect(() => { loadProducts(); loadStores(); loadCategories(); }, [loadProducts, loadStores, loadCategories]);
  useEffect(() => { if (selectedId) loadProductDetail(selectedId); }, [selectedId, loadProductDetail]);

  const saveProduct = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = { name: form.name, brand: form.brand, description: form.description, categoryId: form.categoryId || null, isActive: form.isActive };
      if (selectedId) {
        await api.put(`/v1/market/admin/products/${selectedId}`, payload, { headers: authHeaders() });
      } else {
        const res = await api.post('/v1/market/admin/products', payload, { headers: authHeaders() });
        const created = res.data?.data || res.data;
        if (created?.id) setSelectedId(created.id);
      }
      if (imageFile && selectedId) {
        const fd = new FormData();
        fd.append('image', imageFile);
        await api.post(`/v1/market/admin/products/${selectedId}/image`, fd, { headers: authHeaders() });
      }
      await loadProducts();
      if (selectedId) await loadProductDetail(selectedId);
    } catch (err) {
      setError(getErrorMessage(err, 'ذخیره ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const uploadPreview = imageFile ? URL.createObjectURL(imageFile) : (form.image || '');

  const addVariant = async () => {
    if (!selectedId) return;
    if (!variantForm.modelCode.trim()) { setError('کد مدل الزامی است.'); return; }
    setError('');
    try {
      const res = await api.post(`/v1/market/admin/products/${selectedId}/variants`, { modelCode: variantForm.modelCode.trim(), title: variantForm.title.trim() || null }, { headers: authHeaders() });
      const v = res.data?.data || res.data;
      setVariantForm({ modelCode: '', title: '' });
      await loadProductDetail(selectedId);
      if (v?.id) setSelectedVariantId(v.id);
    } catch (err) {
      setError(getErrorMessage(err, 'افزودن مدل ناموفق بود.'));
    }
  };

  const deleteVariant = async (id) => {
    if (!id) return;
    if (!window.confirm('این مدل و همه پیشنهادهایش حذف شود؟')) return;
    setError('');
    try {
      await api.delete(`/v1/market/admin/variants/${id}`, { headers: authHeaders() });
      await loadProductDetail(selectedId);
    } catch (err) {
      setError(getErrorMessage(err, 'حذف مدل ناموفق بود.'));
    }
  };

  const resetOfferForm = () => {
    setOfferForm({ id: '', storeId: '', price: '', stock: '', minOrderQuantity: '1', leadTimeDays: '', status: 'ACTIVE' });
    setEditingOfferId('');
  };

  const saveOffer = async () => {
    if (!selectedVariantId) { setError('ابتدا یک مدل انتخاب کنید.'); return; }
    if (!offerForm.storeId || !offerForm.price) { setError('فروشگاه و قیمت الزامی است.'); return; }
    setError('');
    try {
      const payload = {
        storeId: offerForm.storeId,
        price: Number(offerForm.price),
        stock: Number(offerForm.stock || 0),
        minOrderQuantity: Number(offerForm.minOrderQuantity || 1),
        leadTimeDays: offerForm.leadTimeDays === '' ? null : Number(offerForm.leadTimeDays),
        status: offerForm.status,
      };
      if (editingOfferId) {
        await api.put(`/v1/market/admin/offers/${editingOfferId}`, payload, { headers: authHeaders() });
      } else {
        await api.post(`/v1/market/admin/variants/${selectedVariantId}/offers`, payload, { headers: authHeaders() });
      }
      resetOfferForm();
      await loadProductDetail(selectedId);
    } catch (err) {
      setError(getErrorMessage(err, 'ذخیره پیشنهاد ناموفق بود.'));
    }
  };

  const editOffer = (o) => {
    setEditingOfferId(o.id);
    setOfferForm({
      id: o.id,
      storeId: o.storeId || o.store?.id || '',
      price: o.price ?? '',
      stock: o.inventoryQuantity ?? '',
      minOrderQuantity: o.minOrderQuantity ?? '1',
      leadTimeDays: o.leadTimeDays ?? '',
      status: o.status || 'ACTIVE',
    });
  };

  const deleteOffer = async (id) => {
    if (!id) return;
    setError('');
    try {
      await api.delete(`/v1/market/admin/offers/${id}`, { headers: authHeaders() });
      await loadProductDetail(selectedId);
    } catch (err) {
      setError(getErrorMessage(err, 'حذف پیشنهاد ناموفق بود.'));
    }
  };

  const variants = product?.variants || [];
  const offersForVariant = (vid) => (product?.listings || []).filter((l) => (l.variantId || '') === (vid || ''));
  const selectedVariantOffers = selectedVariantId ? offersForVariant(selectedVariantId) : (product?.listings || []).filter((l) => !l.variantId);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-black text-slate-900 dark:text-white">مدیریت محصولات فروشگاه</h1>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 font-bold">محصولات</h2>
          <button type="button" onClick={() => { setSelectedId(''); setProduct(null); setForm({ name: '', brand: '', description: '', categoryId: '', image: '', isActive: true }); setImageFile(null); }} className="mb-3 rounded-lg border px-3 py-1.5 text-xs">محصول جدید</button>
          {loading ? <p className="text-sm text-slate-500">در حال بارگذاری...</p> : (
            <ul className="space-y-2 max-h-[60vh] overflow-auto">
              {products.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setSelectedId(p.id)} className={`w-full rounded-lg border px-3 py-2 text-right text-sm ${selectedId === p.id ? 'border-violet-500 bg-violet-50' : 'border-slate-200'}`}>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2 space-y-4">
          <h2 className="font-bold">ویرایش محصول</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="نام کالا" className="rounded-xl border px-3 py-2 text-sm" />
            <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="برند" className="rounded-xl border px-3 py-2 text-sm" />
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="توضیحات" className="rounded-xl border px-3 py-2 text-sm sm:col-span-2" rows={3} />
            <select value={form.categoryId || ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="rounded-xl border px-3 py-2 text-sm">
              <option value="">بدون دسته</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="flex items-center gap-3">
              {uploadPreview && <img src={uploadPreview} alt="پیش‌نمایش" className="h-20 w-20 object-contain rounded-xl border" onError={(e) => { e.currentTarget.src = '/photos/placeholder.png'; }} />}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> منتشر شده (فعال)</label>
          <div className="flex gap-2">
            <Button type="button" loading={saving} onClick={saveProduct}>ذخیره تغییرات</Button>
            {selectedId && <Button type="button" className="!bg-red-600" onClick={async () => { if (!window.confirm('این محصول حذف/غیرفعال شود؟')) return; try { await api.delete(`/v1/market/admin/products/${selectedId}`, { headers: authHeaders() }); setSelectedId(''); setProduct(null); setForm({ name: '', brand: '', description: '', categoryId: '', image: '', isActive: true }); await loadProducts(); } catch (err) { setError(getErrorMessage(err, 'حذف ناموفق بود.')); } }}>حذف محصول</Button>}
          </div>

          {selectedId && (
            <>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <h3 className="mb-2 font-bold">مدل‌ها</h3>
                <div className="mb-2 flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button key={v.id} type="button" onClick={() => setSelectedVariantId(v.id)} className={`rounded-lg border px-3 py-1.5 text-xs ${selectedVariantId === v.id ? 'border-violet-500 bg-violet-50' : 'border-slate-200'}`}>
                      {v.modelCode} {v.title ? `- ${v.title}` : ''} — پیشنهاد: {(v.listings || []).length}
                    </button>
                  ))}
                  {variants.length === 0 && <p className="text-xs text-slate-500">مدلی ثبت نشده است.</p>}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <input value={variantForm.modelCode} onChange={(e) => setVariantForm({ ...variantForm, modelCode: e.target.value })} placeholder="کد مدل" className="rounded-xl border px-3 py-2 text-sm" />
                  <input value={variantForm.title} onChange={(e) => setVariantForm({ ...variantForm, title: e.target.value })} placeholder="عنوان مدل" className="rounded-xl border px-3 py-2 text-sm" />
                  <Button type="button" onClick={addVariant}>افزودن مدل</Button>
                </div>
                {selectedVariantId && (
                  <div className="mt-2">
                    <Button type="button" className="!bg-red-600" onClick={() => deleteVariant(selectedVariantId)}>حذف مدل انتخاب‌شده</Button>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <h3 className="mb-2 font-bold">پیشنهادها (مدل انتخاب‌شده)</h3>
                <div className="mb-3 space-y-2">
                  {selectedVariantOffers.map((o) => (
                    <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                      <span>{o.store?.name || o.storeId} — {o.price} تومان — موجودی {o.inventoryQuantity} — {o.status}</span>
                      <span className="flex gap-2">
                        <button type="button" onClick={() => editOffer(o)} className="text-blue-600">ویرایش</button>
                        <button type="button" onClick={() => deleteOffer(o.id)} className="text-red-600">حذف</button>
                      </span>
                    </div>
                  ))}
                  {selectedVariantOffers.length === 0 && <p className="text-xs text-slate-500">پیشنهادی ثبت نشده است.</p>}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select value={offerForm.storeId} onChange={(e) => setOfferForm({ ...offerForm, storeId: e.target.value })} className="rounded-xl border px-3 py-2 text-sm">
                    <option value="">فروشگاه داخلی</option>
                    {stores.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
                  </select>
                  <input value={offerForm.price} onChange={(e) => setOfferForm({ ...offerForm, price: e.target.value })} placeholder="قیمت (تومان)" className="rounded-xl border px-3 py-2 text-sm" />
                  <input value={offerForm.stock} onChange={(e) => setOfferForm({ ...offerForm, stock: e.target.value })} placeholder="موجودی" className="rounded-xl border px-3 py-2 text-sm" />
                  <input value={offerForm.minOrderQuantity} onChange={(e) => setOfferForm({ ...offerForm, minOrderQuantity: e.target.value })} placeholder="حداقل سفارش" className="rounded-xl border px-3 py-2 text-sm" />
                  <input value={offerForm.leadTimeDays} onChange={(e) => setOfferForm({ ...offerForm, leadTimeDays: e.target.value })} placeholder="زمان تحویل (روز)" className="rounded-xl border px-3 py-2 text-sm" />
                  <select value={offerForm.status} onChange={(e) => setOfferForm({ ...offerForm, status: e.target.value })} className="rounded-xl border px-3 py-2 text-sm">
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="UNAVAILABLE">UNAVAILABLE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
                <div className="mt-2 flex gap-2">
                  <Button type="button" onClick={saveOffer}>{editingOfferId ? 'ذخیره پیشنهاد' : 'افزودن پیشنهاد'}</Button>
                  {editingOfferId && <button type="button" onClick={resetOfferForm} className="rounded-lg border px-3 py-1.5 text-xs">لغو</button>}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
