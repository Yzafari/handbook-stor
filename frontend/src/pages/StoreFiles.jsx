import { Link } from 'react-router-dom';

export default function StoreFiles() {
  return (
    <div dir="rtl" className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">فروشگاه من</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          وارد کردن کالا از طریق فایل اکسل دیگر پشتیبانی نمی‌شود. ثبت و ویرایش کالاها به صورت دستی توسط مدیر انجام می‌شود.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-700 dark:text-slate-200">
          برای مدیریت کالاها به پنل مدیریت مراجعه کنید.
        </p>
        <Link to="/admin/market/products" className="mt-4 inline-block rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white">
          مدیریت کالاها
        </Link>
      </div>
    </div>
  );
}