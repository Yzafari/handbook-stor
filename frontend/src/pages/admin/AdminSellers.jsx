import { useCallback, useEffect, useState } from 'react';
import {
  approveAdminSeller,
  fetchAdminSeller,
  fetchAdminStoreDocument,
  fetchAdminSellers,
  rejectAdminSeller
} from '../../services/market.service.js';

function documentNameFromUrl(url) {
  const clean = String(url || '').split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || '';
}

const STATUS_LABELS = {
  PENDING: 'در انتظار بررسی ادمین',
  UNDER_REVIEW: 'در حال بررسی',
  NEEDS_CORRECTION: 'نیازمند اصلاح',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده'
};

function formatToman(value) {
  const price = Number(value) || 0;
  const formatted = Math.round(price).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '/');
  return `${formatted.replace(/[0-9]/g, (d) => String.fromCharCode(d.charCodeAt(0) + 1728))} تومان`;
}

export default function AdminSellers() {
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchAdminSellers({ status: statusFilter, limit: 50 });
      setItems(result.items || []);
    } catch (err) {
      setError(err?.response?.data?.message || 'دریافت درخواست‌ها ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (id) => {
    setSelected(null);
    setDetailLoading(true);
    setShowReject(false);
    setReason('');
    setReasonError('');
    setNotice('');
    try {
      const detail = await fetchAdminSeller(id);
      setSelected(detail);
    } catch (err) {
      setError(err?.response?.data?.message || 'دریافت جزئیات درخواست ناموفق بود.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setNotice('');
    try {
      await approveAdminSeller(selected.id);
      setNotice('درخواست تأیید شد و فروشگاه و اقلام آن در بازار عمومی منتشر شد.');
      setSelected(null);
      await load();
    } catch (err) {
      setNotice(err?.response?.data?.message || 'تأیید درخواست ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadDocument = async (doc) => {
    try {
      const name = documentNameFromUrl(doc.url);
      if (name && /^[A-Za-z0-9_-]+-[0-9a-f-]{36}\.(jpg|png|pdf)$/.test(name)) {
        const blob = await fetchAdminStoreDocument(selected.id, name);
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = doc.title || name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
        return;
      }
      if (doc.url) window.open(doc.url, '_blank', 'noopener,noreferrer');
    } catch {
      setNotice('دانلود مدرک ناموفق بود.');
    }
  };

  const handleReject = async () => {
    if (!selected || submitting) return;
    const normalizedReason = reason.trim();
    if (!normalizedReason) {
      setReasonError('وارد کردن دلیل رد درخواست الزامی است.');
      return;
    }
    if (normalizedReason.length < 10) {
      setReasonError('دلیل رد باید حداقل ۱۰ نویسه باشد.');
      return;
    }
    setSubmitting(true);
    setReasonError('');
    try {
      await rejectAdminSeller(selected.id, normalizedReason);
      setNotice('درخواست رد شد و دلیل آن به صورت تیکت برای کاربر ثبت شد.');
      setSelected(null);
      setShowReject(false);
      await load();
    } catch (err) {
      setReasonError(err?.response?.data?.message || 'رد درخواست ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  const excelItems = Array.isArray(selected?.applicationItems) ? selected.applicationItems : [];
  const documents = Array.isArray(selected?.documents) ? selected.documents : [];

  return (
    <div dir="rtl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black">بررسی درخواست‌های فروشندگی</h1>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="PENDING">در انتظار بررسی ادمین</option>
          <option value="APPROVED">تأییدشده</option>
          <option value="REJECTED">ردشده</option>
        </select>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </div>
      )}

      {detailLoading && <p className="text-sm text-slate-500">در حال دریافت جزئیات...</p>}

      {selected ? (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">{selected.name}</h2>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
            >
              بستن
            </button>
          </div>

          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">مدیر فروشگاه:</dt><dd>{selected.managerName || '—'}</dd></div>
            <div><dt className="text-slate-500">شماره تماس:</dt><dd>{selected.phone || '—'}</dd></div>
            <div><dt className="text-slate-500">استان / شهر:</dt><dd>{[selected.province, selected.city].filter(Boolean).join(' / ') || '—'}</dd></div>
            <div><dt className="text-slate-500">شماره مجوز:</dt><dd>{selected.licenseNumber || '—'}</dd></div>
            <div className="sm:col-span-2"><dt className="text-slate-500">نشانی:</dt><dd>{selected.address || '—'}</dd></div>
            <div><dt className="text-slate-500">وضعیت:</dt><dd>{STATUS_LABELS[selected.status] || selected.status}</dd></div>
            <div><dt className="text-slate-500">فایل اکسل:</dt><dd>{selected.applicationExcelName || 'بدون فایل'}</dd></div>
          </dl>

          {documents.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-bold">مدارک آپلودشده</h3>
              <ul className="space-y-1 text-sm">
                {documents.map((doc, index) => (
                  <li key={`${doc.url}-${index}`} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadDocument(doc)}
                      className="text-blue-600 underline"
                    >
                      دانلود: {doc.title || doc.url}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-sm font-bold">اقلام ارسالی از فایل اکسل ({excelItems.length} کالا)</h3>
            {excelItems.length === 0 ? (
              <p className="text-sm text-slate-500">فایل اکسلاقلام ارسال نشده است.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th className="p-2">نام کالا</th>
                      <th className="p-2">برند</th>
                      <th className="p-2">کد کالا</th>
                      <th className="p-2">قیمت</th>
                      <th className="p-2">موجودی</th>
                      <th className="p-2">دسته‌بندی</th>
                    </tr>
                  </thead>
                  <tbody>
                    {excelItems.map((item, index) => (
                      <tr key={`${item.code}-${index}`} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="p-2">{item.name}</td>
                        <td className="p-2">{item.brand || '—'}</td>
                        <td className="p-2">{item.code}</td>
                        <td className="p-2">{formatToman(item.price)}</td>
                        <td className="p-2">{item.stock ?? 0}</td>
                        <td className="p-2">{item.category || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {showReject ? (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-4 dark:border-red-900 dark:bg-red-950/40">
              <label className="block text-sm font-bold" htmlFor="reject-reason">
                دلیل رد درخواست (در تیکت کاربر نمایش داده می‌شود):
              </label>
              <textarea
                id="reject-reason"
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (reasonError) setReasonError('');
                }}
                rows={3}
                placeholder="مثال: شماره مجوز معتبر نیست و قیمت ۳ ردیف اکسل خالی است."
                className="w-full rounded-lg border border-slate-300 p-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              {reasonError && <p className="text-sm text-red-600 dark:text-red-300">{reasonError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleReject()}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت رد و ارسال تیکت'}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowReject(false); setReasonError(''); }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
                >
                  انصراف
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting || !['PENDING', 'NEEDS_CORRECTION'].includes(selected.status)}
                onClick={() => void handleApprove()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {submitting ? 'در حال ارسال...' : 'تأیید و انتشار در فروشگاه'}
              </button>
              <button
                type="button"
                disabled={submitting || !['PENDING', 'NEEDS_CORRECTION', 'UNDER_REVIEW'].includes(selected.status)}
                onClick={() => { setShowReject(true); setReasonError(''); }}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                رد درخواست
              </button>
            </div>
          )}
        </div>
      ) : loading ? (
        <p className="text-sm text-slate-500">در حال بارگذاری...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">درخواستی با این وضعیت وجود ندارد.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openDetail(item.id)}
              className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-right text-sm transition hover:border-violet-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="font-bold">{item.name}</p>
                <p className="text-xs text-slate-500">{item.ownerName || item.ownerEmail || ''}</p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                {STATUS_LABELS[item.status] || item.status}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
