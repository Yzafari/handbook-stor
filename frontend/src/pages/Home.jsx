import { Link, useNavigate } from 'react-router-dom';
import {
  Bell, BellOff, Calculator, Camera, ChevronLeft, ChevronRight, ClipboardList,
  CreditCard, Gamepad2, Link2, MessageCircle, Receipt, Search, ShieldCheck, Store,
  Users, Zap,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth';
import { useNotificationsEnabled } from '../hooks/useNotificationsEnabled.js';
import { OpportunitiesSection } from '../features/opportunities/OpportunitiesSection.jsx';

const MODULES = [
  { id: 'bill-payment', label: 'پرداخت قبض', to: '/bill-payment', icon: CreditCard, tint: '#3B9EFF', grad: 'from-[#0B3D91] to-[#1D6FE0]' },
  { id: 'bill-calculator', label: 'استانداردها و دستورالعمل‌ها', to: '/standards', icon: Receipt, tint: '#18D68C', grad: 'from-[#0B5C4A] to-[#14A877]' },
  { id: 'engineering', label: 'محاسبات و ابزارهای فنی', to: '/tools', icon: Calculator, tint: '#FFC21A', grad: 'from-[#16345C] to-[#2A5A9A]' },
  { id: 'safety', label: 'پیام‌ها و اصول ایمنی', to: '/safety', icon: ShieldCheck, tint: '#18D68C', grad: 'from-[#0B5C4A] to-[#14A877]' },
  { id: 'project', label: 'پروژه‌های من', to: '/projects', icon: ClipboardList, tint: '#B79CFF', grad: 'from-[#3B2A7A] to-[#6A4FD0]' },
  { id: 'useful-links', label: 'لینک‌های مفید و خدمات الکترونیکی', to: '/useful-links', icon: Link2, tint: '#3B9EFF', grad: 'from-[#0B3D91] to-[#1D6FE0]' },
];

export default function Home() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [notificationsEnabled] = useNotificationsEnabled();
  const isRTL = true;
  const Chevron = isRTL ? ChevronLeft : ChevronRight;
  const headline = user?.name || user?.fullName
    ? `سلام ${user?.name || user?.fullName}`
    : 'هندبوک توزیع';

  const getJobRoleAvatar = (role) => (role ? role.charAt(0) : '👤');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950" dir="rtl">
      {/* Web access notice */}
      <div className="bg-amber-50 px-4 py-3 text-center text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        نسخه وب هندبوک توزیع در حالت عادی صرفاً امکان دسترسی به فروشگاه را فراهم می‌کند. برای استفاده از امکانات مهندسی، محاسباتی، آموزشی و سایر خدمات برنامه، باید حساب کاربری و اشتراک فعال داشته باشید. پس از ورود و تأیید اشتراک، امکانات حساب شما به‌صورت آنلاین با نسخه موبایل همگام خواهد شد.
      </div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#06152B] to-[#0B3D91] px-4 pb-12 pt-6 text-white">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFC21A]">
                <Zap className="h-5 w-5 text-[#04121F]" />
              </div>
              <span className="text-lg font-extrabold">هندبوک توزیع</span>
            </div>
            <div className="flex items-center gap-2">
              {isAuthenticated && (
                <Link
                  to="/notifications"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/15"
                  aria-label="اعلان‌ها"
                >
                  {notificationsEnabled ? <Bell className="h-5 w-5 text-white" /> : <BellOff className="h-5 w-5 text-white/70" />}
                </Link>
              )}
              <Link
                to={isAuthenticated ? '/profile' : '/login'}
                className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/50 bg-white/15 text-2xl"
                aria-label="پروفایل"
              >
                {getJobRoleAvatar(user?.jobRole)}
              </Link>
            </div>
          </div>
          <h1 className="mt-8 text-2xl font-extrabold leading-9">{headline}</h1>
        </div>
      </section>

      {/* Search */}
      <div className="-mt-7 px-4">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/search' : '/login')}
            className="flex flex-1 items-center gap-3 text-right"
          >
            <Search className="h-5 w-5 text-slate-400" />
            <span className="text-sm text-slate-400">جست‌وجو در هندبوک...</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/camera' : '/login')}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300"
            aria-label="دوربین"
          >
            <Camera className="h-5 w-5" />
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6">
        {/* Modules */}
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">ماژول‌ها</h2>
          <span className="text-xs text-slate-500">دسترسی سریع به خدمات</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.id}
                to={m.to}
                className={`group relative h-32 overflow-hidden rounded-2xl bg-gradient-to-br ${m.grad} p-3 text-white shadow-md transition hover:shadow-lg`}
              >
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                <div className="relative flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl"
                      style={{ backgroundColor: m.tint }}
                    >
                      <Icon className="h-5 w-5 text-[#04121F]" />
                    </div>
                    <Chevron className="h-4 w-4 text-white/80" />
                  </div>
                  <span className="text-sm font-extrabold leading-5">{m.label}</span>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Chat card */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">گفت‌وگو</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">همکاران و فرصت‌های شغلی</p>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </div>
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            در انتظار پیام جدید...
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
            <Users className="h-4 w-4" />
            <span>۵ همکار</span>
          </div>
        </div>

        {/* Market card */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
              <Store className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">فروشگاه</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">محصولات و فروشندگان</p>
            </div>
          </div>
          <Link
            to="/market"
            className="mt-4 flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700"
          >
            ورود به فروشگاه
          </Link>
        </div>

        {/* Auctions and job ads */}
        <OpportunitiesSection />

        {/* Ticket card */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">تیکت به ادمین</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">پشتیبانی و پیگیری</p>
            </div>
          </div>
          <Link to="/tickets" className="mt-4 flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700">
            ارسال تیکت
          </Link>
        </div>

        <p className="mt-8 text-center text-xs text-slate-400">
          {isAuthenticated ? 'نسخه وب هندبوک توزیع' : 'برای دسترسی کامل وارد شوید'}
        </p>
      </main>

      {/* FABs */}
      <Link
        to={isAuthenticated ? '/tools' : '/login'}
        className="fixed bottom-6 right-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 shadow-lg transition hover:bg-emerald-600"
        aria-label="ماشین‌حساب"
      >
        <Calculator className="h-7 w-7 text-[#04140E]" />
      </Link>
      <Link
        to="/game"
        className="fixed bottom-6 left-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400 shadow-lg transition hover:bg-amber-500"
        aria-label="بازی"
      >
        <Gamepad2 className="h-7 w-7 text-[#04140E]" />
      </Link>
    </div>
  );
}
