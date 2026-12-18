import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import ImageUploader from '../components/ImageUploader.jsx';
import Modal from '../components/common/Modal.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { useToast } from '../hooks/useToast.js';
import {
  createSellerProduct,
  deleteSellerProduct,
  fetchSellerCategories,
  fetchSellerProducts,
  updateSellerProduct,
} from '../services/market-seller-products.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatToman, toEnglishDigits, toPersianDigits } from '../utils/format.js';

const PAGE_SIZE = 20;

const AVAILABILITY_OPTIONS = [
  ['IN_STOCK', 'موجود'],
  ['OUT_OF_STOCK', 'ناموجود'],
  ['ON_REQUEST', 'استعلامی'],
];
const AVAILABILITY_LABELS = Object.fromEntries(AVAILABILITY_OPTIONS);

const STATUS_LABELS = {
  DRAFT: 'پیش‌نویس',
  PENDING_REVIEW: 'در انتظار بررسی',
  ACTIVE: 'فعال',
  INACTIVE: 'غیرفعال',
  SUSPENDED: 'معلق',
  UNAVAILABLE: 'ناموجود',
  HIDDEN: 'پنهان',
};

const EMPTY_FORM = {
  name: '',
  price: '',
  categoryId: '',
  availability: 'IN_STOCK',
  inventoryQuantity: '0',
  minOrderQuantity: '1',
  description: '',
  images: '',
};

function toNumber(value, fallback) {
  const normalized = toEnglishDigits(String(value ?? '').trim()).replace(/[,\s]/g, '');
  if (normalized === '') return fallback;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : fallback;
}

function productToForm(product) {
  return {
    name: product?.name ?? '',
    price: product?.priceAmount ?? product?.price?.amount ?? '',
    categoryId: product?.categoryId ?? product?.category?.id ?? '',
    availability: product?.availability ?? 'IN_STOCK',
    inventoryQuantity: String(product?.inventoryQuantity ?? 0),
    minOrderQuantity: String(product?.minOrderQuantity ?? 1),
    description: product?.description ?? '',
    images: Array.isArray(product?.images) ? product.images.join('\n') : '',
  };
}

function formToPayload(form) {
  const images = String(form.images || '')
    .split(/[\\n,]+/)
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    name: form.name.trim(),
    price: toNumber(form.price, NaN),
    categoryId: form.categoryId,
    availability: form.availability,
    inventoryQuantity: Math.max(0, toNumber(form.inventoryQuantity, 0)),
    minOrderQuantity: Math.max(1, toNumber(form.minOrderQuantity, 1)),
    description: form.description.trim() || undefined,
    images: images.length > 0 ? images : undefined,
  };
}

function formatProductPrice(product) {
  if (product?.price?.verified && product?.price?.amount != null) {
    return formatToman(product.price.amount);
  }
  return 'استعلام قیمت';
}

export default function SellerProducts() {
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_SIZE, total: 0, hasMore: false });
  const [page, setPage] = useState(1);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchSellerProducts({ page, limit: PAGE_SIZE, includeDeleted });
      setProducts(result.items);
      setMeta(result.meta ?? { page, limit: PAGE_SIZE, total: result.items.length, hasMore: false });
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات فروشگاه ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [page, includeDeleted]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetchSellerCategories()
      .then((items) => setCategories(Array.isArray(items) ? items : []))
      .catch(() => setCategories([]));
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, categoryId: categories[0]?.id ?? '' });
    setFormOpen(true);
  };

  const openEdit = (product) => {
    setEditing(product);
    setForm(productToForm(product));
    setFormOpen(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    if (!form.name.trim() || form.name.trim().length < 2) {
      showToast('نام محصول باید حداقل ۲ نویسه باشد.', 'error');
      return;
    }
    if (!Number.isFinite(toNumber(form.price, NaN)) || toNumber(form.price, -1) < 0) {
      showToast('قیمت معتبر وارد کنید.', 'error');
      return;
    }
    if (!form.categoryId) {
      showToast('دسته‌بندی محصول را انتخاب کنید.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = formToPayload(form);
      if (editing) {
        await updateSellerProduct(editing.id, payload);
        showToast('محصول با موفقیت به‌روزرسانی شد.', 'success');
      } else {
        await createSellerProduct(payload);
        showToast('محصول با موفقیت ایجاد شد.', 'success');
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      showToast(getErrorMessage(err, 'ذخیره محصول ناموفق بود.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteSellerProduct(deleting.id);
      showToast('محصول حذف شد.', 'success');
      setDeleting(null);
      await load();
    } catch (err) {
      showToast(getErrorMessage(err, 'حذف محصول ناموفق بود.'), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil((Number(meta.total) || 0) / (Number(meta.limit) || PAGE_SIZE)));

  // Contact bar HTML
  const contactBar = (
    <div className="mt-3 rounded-xl border border-slate-200 bg-blue-50 px-4 py-2 text-sm text-blue-800 dark:border-slate-700 dark:bg-blue-950/40 dark:text-blue-200">
      <span className="font-bold">تماس با پشتیبانی فروشگاه:</span> <a href="tel:08346524465" className="font-bold underline" dir="ltr">08346524465</a>
    </div>
  );

  const renderBody = () => {
    if (loading) {
      return (
        <div className="p-4">
          <LoadingState label="در حال دریافت محصولات..." />
        </div>
      );
    }
    if (error) {
      return (
        <div className="p-4">
          <ErrorState message={error} onRetry={load} />
        </div>
      );
    }
    if (products.length === 0) {
      return (
        <div className="p-4">
          <EmptyState
            title="محصولی ثبت نشده است"
            description="برای شروع، اولین محصول فروشگاه خود را اضافه کنید."
            action={<Button type="button" onClick={openCreate}><Plus className="size-4" /> افزودن محصول</Button>}
          />
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">نام</th>
              <th className="px-4 py-3">قیمت</th>
              <th className="px-4 py-3">موجودی</th>
              <th className="px-4 py-3">وضعیت</th>
              <th className="px-4 py-3">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {products.map((product) => {
              const deleted = Boolean(product.deletedAt) || product.isActive === false;
              return (
                <tr key={product.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{product.name || '—'}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {product.category?.name || '—'} · {product.code || '—'}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-200">
                    {formatProductPrice(product)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-200">
                    {toPersianDigits(product.inventoryQuantity ?? 0)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${deleted ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                      {deleted ? 'حذف‌شده' : (STATUS_LABELS[product.status] ?? product.status ?? '—')}
                    </span>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {AVAILABILITY_LABELS[product.availability] ?? product.availability ?? '—'}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" className="text-xs" onClick={() => openEdit(product)}>
                        <Pencil className="size-3.5" /> ویرایش
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        className="text-xs"
                        disabled={deleted}
                        onClick={() => setDeleting(product)}
                      >
                        <Trash2 className="size-3.5" /> حذف
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">محصولات فروشگاه من</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            محصولات فروشگاه خود را ایجاد، ویرایش یا حذف کنید.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeDeleted}
              onChange={(event) => { setIncludeDeleted(event.target.checked); setPage(1); }}
            />
            نمایش حذف‌شده‌ها
          </label>
          <Button type="button" variant="secondary" loading={loading} onClick={load}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
          <Button type="button" onClick={openCreate}>
            <Plus className="size-4" /> افزودن محصول
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {renderBody()}
      </div>

      {contactBar}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-300">
        <p>
          صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)} · مجموع {toPersianDigits(meta.total ?? 0)} محصول
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>
            صفحه قبل
          </Button>
          <Button type="button" variant="outline" disabled={page >= totalPages || loading} onClick={() => setPage((value) => value + 1)}>
            صفحه بعد
          </Button>
        </div>
      </div>

      <Modal
        open={formOpen}
        onClose={() => { if (!saving) { setFormOpen(false); setEditing(null); } }}
        title={editing ? 'ویرایش محصول' : 'افزودن محصول'}
        confirmLoading={saving}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="seller-product-name" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام محصول</label>
            <input
              id="seller-product-name"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="seller-product-price" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">قیمت (تومان)</label>
              <input
                id="seller-product-price"
                inputMode="numeric"
                value={form.price}
                onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="seller-product-category" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">دسته‌بندی</label>
              <select
                id="seller-product-category"
                value={form.categoryId}
                onChange={(event) => setForm((current) => ({ ...current, categoryId: event.target.value }))}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">انتخاب کنید</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="seller-product-availability" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">وضعیت موجودی</label>
              <select
                id="seller-product-availability"
                value={form.availability}
                onChange={(event) => setForm((current) => ({ ...current, availability: event.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {AVAILABILITY_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="seller-product-inventory" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">موجودی</label>
              <input
                id="seller-product-inventory"
                inputMode="numeric"
                value={form.inventoryQuantity}
                onChange={(event) => setForm((current) => ({ ...current, inventoryQuantity: event.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="seller-product-min-order" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">حداقل سفارش</label>
              <input
                id="seller-product-min-order"
                inputMode="numeric"
                value={form.minOrderQuantity}
                onChange={(event) => setForm((current) => ({ ...current, minOrderQuantity: event.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
          <div>
            <label htmlFor="seller-product-description" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">توضیحات (اختیاری)</label>
            <textarea
              id="seller-product-description"
              rows={3}
              value={form.description}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="seller-product-images" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نشانی تصاویر (هر خط یک نشانی)</label>
            <textarea
              id="seller-product-images"
              rows={2}
              dir="ltr"
              value={form.images}
              onChange={(event) => setForm((current) => ({ ...current, images: event.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          {editing?.id && (
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">تصویر محصول</label>
              <ImageUploader productId={editing.id} currentImageUrl={editing.imageUrl ?? null} onUploaded={(url) => setEditing((prev) => (prev ? { ...prev, imageUrl: url } : prev))} />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => { setFormOpen(false); setEditing(null); }}>
              انصراف
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'ذخیره تغییرات' : 'ایجاد محصول'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => { if (!deleteBusy) setDeleting(null); }}
        title="حذف محصول"
        description={`آیا از حذف «${deleting?.name || 'این محصول'}» مطمئن هستید؟ این محصول از فهرست فعال حذف می‌شود.`}
        confirmVariant
        confirmText="حذف محصول"
        confirmLoading={deleteBusy}
        onConfirm={handleDelete}
      />
    </div>
  );
}