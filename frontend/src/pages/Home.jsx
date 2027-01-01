import { Link, useNavigate } from 'react-router-dom';
import {
  Bell, BellOff, Calculator, Camera, ChevronLeft, ChevronRight, ClipboardList,
  CreditCard, FileText, Gamepad2, Link2, Lock, MessageCircle, Search, ShieldCheck, Store,
  Users, Zap,
} from 'lucide-react';

import { useAuth } from '../hooks/useAuth';
import { useSubscriptionStatus } from '../hooks/useSubscriptionStatus.js';
import { useNotificationsEnabled } from '../hooks/useNotificationsEnabled.js';
import { OpportunitiesSection } from '../features/opportunities/OpportunitiesSection.jsx';

const MODULES = [
  { id: 'engineering', label: 'محاسبات فنی', to: '/tools', icon: Calculator, tint: '#FFC21A', grad: 'from-[#16345C] to-[#2A5A9A]', photo: 'engineering' },
  { id: 'bill-calculator', label: 'دستورالعمل‌ها و استانداردها', to: '/standards', icon: FileText, tint: '#18D68C', grad: 'from-[#0B5C4A] to-[#14A877]', photo: 'taghiz' },
  { id: 'safety', label: 'پیام‌ها و اصول ایمنی', to: '/safety', icon: ShieldCheck, tint: '#18D68C', grad: 'from-[#0B5C4A] to-[#14A877]', photo: 'safety' },
  { id: 'project', label: 'پروژه‌های من', to: '/projects', icon: ClipboardList, tint: '#B79CFF', grad: 'from-[#3B2A7A] to-[#6A4FD0]', photo: 'project' },
  { id: 'useful-links', label: 'لینک‌های مفید', to: '/useful-links', icon: Link2, tint: '#3B9EFF', grad: 'from-[#0B3D91] to-[#1D6FE0]', photo: 'link.png' },
  { id: 'bill-payment', label: 'پرداخت قبض', to: '/bill-payment', icon: CreditCard, tint: '#3B9EFF', grad: 'from-[#0B3D91] to-[#1D6FE0]', photo: 'ghabz' },
];

export default function Home() {
  const { user, isAuthenticated } = useAuth();
  const subscription = useSubscriptionStatus();
  const featureLocked = isAuthenticated && subscription.isExpired;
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
      <div className="bg-amber-50 px-4 py-0.5 text-center text-[10px] leading-tight text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        نسخه وب هندبوک توزیع در حالت عادی صرفاً امکان دسترسی به فروشگاه را فراهم می‌کند. برای استفاده از امکانات مهندسی، محاسباتی، آموزشی و سایر خدمات برنامه، باید حساب کاربری و اشتراک فعال داشته باشید. پس از ورود و تأیید اشتراک، امکانات حساب شما به‌صورت آنلاین با نسخه موبایل همگام خواهد شد.
      </div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#06152B] to-[#0B3D91] px-4 pb-3 pt-2 text-white">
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
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold leading-9">{headline}</h1>
            {isAuthenticated && subscription.isTrial && (
              <span className="inline-flex shrink-0 items-center rounded-full bg-amber-300/20 px-3 py-1 text-xs font-extrabold text-amber-200 ring-1 ring-amber-300/60">
                نسخه آزمایشی
              </span>
            )}
          </div>
          {isAuthenticated && subscription.isExpired && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-rose-200">اشتراک منقضی شده است</span>
              <Link
                to="/pricing"
                className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-extrabold text-[#04121F]"
              >
                رفتن به فروشگاه
              </Link>
            </div>
          )}
          {isAuthenticated && subscription.showCountdown && (
            <p className="mt-1.5 text-sm font-bold text-amber-200" data-testid="subscription-countdown">
              {subscription.countdownText}
            </p>
          )}
        </div>
      </section>

      {/* Search */}
      <div className="-mt-7 px-4">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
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

      <main className="mx-auto max-w-6xl px-4 pb-[130px] pt-7">
        {/* Modules — the freed ticket banner space goes to this main section */}
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">ماژول‌ها</h2>
          <span className="text-xs text-slate-500">دسترسی سریع به خدمات</span>
        </div>
        <div className="grid grid-cols-2 gap-[14px] mb-[22px]">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.id}
                to={featureLocked ? '/pricing' : m.to}
                aria-disabled={featureLocked || undefined}
                data-locked={featureLocked ? 'true' : undefined}
                className={`group relative h-[132px] overflow-hidden rounded-[20px] p-3 text-white shadow-md transition hover:shadow-lg ${m.photo ? '' : 'bg-gradient-to-br ' + m.grad} ${featureLocked ? 'opacity-70' : ''}`}
                style={m.photo ? { backgroundImage: `url('/${m.photo.includes('.') ? m.photo : m.photo + '.jpg'}')`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                <div className="absolute inset-0 bg-gradient-to-b from-[rgba(4,14,28,0.05)] to-[rgba(4,14,28,0.9)]" />
                <div className="relative flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <div
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-[11px]"
                      style={{ backgroundColor: m.tint }}
                    >
                      <Icon className="h-[18px] w-[18px] text-[#04121F]" />
                    </div>
                    <Chevron className="h-4 w-4 text-white/80" />
                  </div>
                  <span className="text-[14px] font-extrabold leading-5">{m.label}</span>
                </div>
                {featureLocked && (
                  <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-slate-950/55 text-xs font-extrabold text-white">
                    <Lock className="h-5 w-5" />
                    تمدید اشتراک
                  </span>
                )}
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

        <p className="mt-8 text-center text-xs text-slate-400">
          {isAuthenticated ? 'نسخه وب هندبوک توزیع' : 'برای دسترسی کامل وارد شوید'}
        </p>
      </main>

      {/* FABs */}
      <Link
        to={isAuthenticated ? '/tools' : '/login'}
        className="fixed bottom-6 left-6 flex h-[58px] w-[58px] items-center justify-center rounded-[20px] bg-gradient-to-br from-[#18D68C] to-[#00A36C] shadow-lg transition hover:opacity-90"
        aria-label="ماشین‌حساب"
      >
        <Calculator className="h-[26px] w-[26px] text-[#04140E]" />
      </Link>
      <Link
        to="/game"
        className="fixed bottom-6 right-6 flex h-[58px] w-[58px] items-center justify-center rounded-[20px] bg-gradient-to-br from-[#FFC21A] to-[#E89B00] shadow-lg transition hover:opacity-90"
        aria-label="بازی"
      >
        <Gamepad2 className="h-[26px] w-[26px] text-[#04140E]" />
      </Link>
    </div>
  );
}
