import { useEffect, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { downloadMyStoreFile, fetchMyImportHistory, fetchMyImportJob, uploadMyStoreFile } from '../services/market-store.service.js';
import { useToast } from '../hooks/useToast.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';
import Button from '../components/ui/Button';
import Modal from '../components/common/Modal';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

const STATUS_LABELS = {
  SUCCEEDED: 'موفق',
  PARTIAL: 'موفق با خطا',
  FAILED: 'ناموفق',
  RUNNING: 'در حال پردازش',
  SKIPPED: 'رد شده',
};

const TOTAL_LABELS = [
  ['productsCreated', 'محصولات ایجادشده'],
  ['listingsCreated', 'آگهی‌های ایجادشده'],
  ['listingsUpdated', 'آگهی‌های به‌روزشده'],
  ['priceChanges', 'تغییرات قیمت'],
  ['rowsOk', 'ردیف‌های صحیح'],
  ['rowsError', 'ردیف‌های دارای خطا'],
];

const toCount = (value) => Number(value) || 0;

const HISTORY_LIMIT = 20;

export default function StoreFiles() {
  const { showToast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] ?? null;

    if (selected && selected.size >= MAX_FILE_SIZE_BYTES) {
      showToast('حجم فایل باید کمتر از ۱۰ مگابایت باشد.', 'error');
      event.target.value = '';
      setFile(null);
      return;
    }

    setFile(selected);
  };

  const loadImportHistory = async () => {
    try {
      const history = await fetchMyImportHistory();
      setImportHistory(history);
    } catch (error) {
      if (error.response?.data?.code === 'NOT_A_SELLER') {
        showToast('برای حساب شما فروشگاه تأییدشدهای ثبت نشده است', 'error');
      } else {
        showToast(getErrorMessage(error, 'دریافت تاریخچه ایمپورت ناموفق بود.'), 'error');
      }
    }
  };

  useEffect(() => {
    loadImportHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    try {
      const response = await uploadMyStoreFile(file);
      setResult(response);
      await loadImportHistory();
    } catch (error) {
      showToast(getErrorMessage(error, 'ارسال فایل فروشگاه ناموفق بود.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    let objectUrl = null;

    try {
      const { blob, fileName } = await downloadMyStoreFile();
      objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      showToast(getErrorMessage(error, 'دریافت فایل فروشگاه ناموفق بود.'), 'error');
    } finally {
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        setTimeout(() => URL.revokeObjectURL(urlToRevoke), 0);
      }
      setDownloading(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">فروشگاه من</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          فایل اکسل فروشگاه خود را دریافت کنید، اطلاعات محصولات را در آن تکمیل کنید و سپس برای ثبت به سامانه بارگذاری کنید.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
              <FileSpreadsheet aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="font-bold text-slate-800 dark:text-slate-100">فایل اکسل فروشگاه</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                آخرین نسخه فایل مخصوص فروشگاه شما را دریافت کنید.
              </p>
            </div>
          </div>

          <Button onClick={handleDownload} loading={downloading} disabled={downloading}>
            دریافت فایل اکسل فروشگاه
          </Button>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">انتخاب فایل اکسل تکمیل‌شده</span>
            <input
              type="file"
              accept=".xlsx"
              onChange={handleFileChange}
              disabled={uploading}
              className="block w-full rounded-xl border border-slate-200 p-2 text-sm dark:border-slate-700"
            />
          </label>

          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {file ? `فایل انتخاب‌شده: ${file.name}` : 'هنوز فایلی انتخاب نشده است.'}
          </p>

          <div className="mt-4 flex justify-end">
            <Button onClick={handleUpload} disabled={uploading || !file} loading={uploading}>
              ارسال و بررسی فایل
            </Button>
          </div>
        </div>
      </section>

      {result && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">نتیجه بررسی فایل</h2>

          <div className="mt-3 flex flex-wrap gap-6 text-sm text-slate-600 dark:text-slate-300">
            <p>
              وضعیت:{' '}
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {STATUS_LABELS[result?.status] ?? result?.status ?? 'نامشخص'}
              </span>
            </p>
            <p>
              تعداد خطاها:{' '}
              <span className="font-bold text-red-600 dark:text-red-300">
                {toPersianDigits(toCount(result?.errorCount))}
              </span>
            </p>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {TOTAL_LABELS.map(([key, label]) => (
              <div
                key={key}
                className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"
              >
                <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                <dd className="mt-1 text-lg font-black text-slate-800 dark:text-slate-100">
                  {toPersianDigits(toCount((result?.summary?.totals ?? result?.summary)?.[key]))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">تاریخچه ایمپورت</h2>

        {importHistory.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">تاریخچه‌ای ثبت نشده است.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">تاریخ</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تعداد خطاها</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {importHistory.slice(0, HISTORY_LIMIT).map((item, index) => (
                  <tr key={item?.id ?? index}>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">
                      {formatJalaliDate(item?.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-800 dark:text-slate-100">
                      {STATUS_LABELS[item?.status] ?? item?.status ?? 'نامشخص'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-red-600 dark:text-red-300">
                      {toPersianDigits(toCount(item?.errorCount))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Button variant="secondary" onClick={async () => { const job = await fetchMyImportJob(item.id); setSelectedJob(job); setIsModalOpen(true); }}>جزئیات</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={isModalOpen} onClose={() => setIsModalOpen(false)}>
        {selectedJob?.errors?.length > 0 ? (
          <ul className="space-y-2 text-sm">
            {selectedJob.errors.map((error, index) => (
              <li key={index} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p>شیت: {error?.sheet ?? '—'}</p>
                <p>ردیف: {toPersianDigits(error?.row ?? '—')}</p>
                <p>ستون: {error?.column ?? '—'}</p>
                <p>پیام: {error?.message ?? '—'}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">خطایی ثبت نشده است</p>
        )}
      </Modal>
    </div>
  );
}
