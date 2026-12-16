// TODO(api): connect when backend endpoint is ready
import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';

export default function Departments() {
  return (
    <div dir="rtl" className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">دپارتمان‌ها</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">فهرست دپارتمان‌ها و واحدهای سازمانی.</p>
      </div>

      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
        <Building2 className="mx-auto mb-3 size-10 text-slate-400" aria-hidden="true" />
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">این بخش به‌زودی فعال می‌شود</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
          این بخش به‌زودی فعال می‌شود. برای اطلاع از اخبار، ما را دنبال کنید.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          بازگشت به داشبورد
        </Link>
      </section>
    </div>
  );
}
