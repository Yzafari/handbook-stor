import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';

export default function SubscriptionExpiredNotice({ message = 'اشتراک شما منقضی شده است' }) {
  return (
    <section
      dir="rtl"
      role="alert"
      className="mx-auto my-6 w-full max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm dark:border-amber-900/60 dark:bg-amber-950/40"
    >
      <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
        <Lock className="size-6" />
      </span>
      <h2 className="text-lg font-black text-amber-900 dark:text-amber-200">{message}</h2>
      <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">
        برای دسترسی دوباره به امکانات برنامه، اشتراک خود را از فروشگاه تمدید کنید.
      </p>
      <Link
        to="/pricing"
        className="mt-4 inline-flex items-center justify-center rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-amber-400"
      >
        رفتن به فروشگاه
      </Link>
    </section>
  );
}
