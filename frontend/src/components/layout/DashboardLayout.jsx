import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  Briefcase,
  Building2,
  MessageCircle,
  ChevronDown,
  CreditCard,
  FileText,
  Folder,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Receipt,
  ReceiptText,
  Search,
  ShieldCheck,
  Store,
  User,
  Wrench,
  X,
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../hooks/useToast.js';
import { PRODUCT_NAME } from '../../constants/product.js';
import { ThemeToggle } from '../common/ThemeToggle.jsx';
import api from '../../utils/api.js';
import { fetchNotifications } from '../../services/notifications.service.js';
import { fetchMySubscription } from '../../services/subscription.service.js';
import { useSubscriptionStatus } from '../../hooks/useSubscriptionStatus.js';
import SubscriptionExpiredNotice from '../common/SubscriptionExpiredNotice.jsx';
import { useNotificationsEnabled } from '../../hooks/useNotificationsEnabled.js';
import { formatJalaliDate, toPersianDigits } from '../../utils/format.js';
import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../../utils/realtime.js';

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN'];
const OPEN_WHEN_EXPIRED = ['/market', '/subscription', '/profile', '/settings', '/checkout', '/payment', '/pricing', '/notifications', '/user'];

function isOpenWhenExpired(pathname = '') {
  return OPEN_WHEN_EXPIRED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const SUBSCRIPTION_LABELS = {
  ACTIVE: 'فعال',
  EXPIRED: 'منقضی',
  CANCELLED: 'لغوشده',
  PENDING: 'در انتظار',
  NONE: 'بدون اشتراک',
};

const NAV_GROUPS = [
  {
    title: 'عمومی',
    items: [
      { to: '/dashboard', label: 'داشبورد', icon: LayoutDashboard, end: true },
      { to: '/notifications', label: 'اعلان‌ها', icon: Bell },
    ],
  },
  {
    title: 'دانش فنی',
    items: [
      { to: '/standards', label: 'استانداردها و اسناد', icon: FileText },
      { to: '/tools', label: 'ابزارهای فنی', icon: Wrench },
      { to: '/projects', label: 'پروژه‌های من', icon: Folder },
      { to: '/useful-links', label: 'لینک‌های مفید', icon: Link2 },
      { to: '/safety', label: 'پیام‌ها و اصول ایمنی', icon: ShieldCheck },
      { to: '/chat', label: 'گفت‌وگوی همکاران', icon: MessageCircle },
      { to: '/bill-payment', label: 'پرداخت قبض', icon: ReceiptText },
      { to: '/opportunities', label: 'فرصت‌های شغلی / مزایده', icon: Briefcase },
      { to: '/departments', label: 'دپارتمان‌ها', icon: Building2, badge: 'به‌زودی' },
    ],
  },
  {
    title: 'فروشگاه',
    items: [
      { to: '/market', label: 'فروشگاه', icon: Store },
      { to: '/market/orders', label: 'سفارش‌های من', icon: Receipt },
    ],
  },
  {
    title: 'حساب',
    items: [
      { to: '/subscription', label: 'وضعیت اشتراک', icon: CreditCard },
      { to: '/profile', label: 'پروفایل و تنظیمات', icon: User },
    ],
  },
];

function SidebarContent({ user, isAdmin, onNavigate, onLogout, logoutLoading }) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-100 px-5 py-5 dark:border-slate-800">
        <Link to="/dashboard" onClick={onNavigate} className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 font-black text-white shadow-sm">
            ه
          </div>
          <div>
            <p className="font-black text-slate-900 dark:text-white">{PRODUCT_NAME}</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">فضای کاربری</p>
          </div>
        </Link>
      </div>

      <nav aria-label="منوی برنامه" className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-1 px-3 text-[11px] font-bold text-slate-400">{group.title}</p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end || (item.to !== '/dashboard' && item.to !== '/market')}
                    onClick={onNavigate}
                    className={({ isActive }) => [
                      'flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500',
                      isActive
                        ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                    ].join(' ')}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="ms-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
        {isAdmin && (
          <div>
            <p className="mb-1 px-3 text-[11px] font-bold text-slate-400">مدیریت</p>
            <Link
              to="/admin"
              onClick={onNavigate}
              className="flex min-h-10 items-center gap-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300"
            >
              <ShieldCheck className="size-4" /> پنل مدیریت
            </Link>
          </div>
        )}
      </nav>

      <div className="mt-auto border-t border-slate-100 p-4 dark:border-slate-800">
        <div className="mb-3 min-w-0 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{user?.fullName || user?.name || 'کاربر'}</p>
          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" dir="ltr">{user?.email || user?.phone || ''}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          disabled={logoutLoading}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut className="size-4" /> {logoutLoading ? 'در حال خروج...' : 'خروج از حساب'}
        </button>
      </div>
    </div>
  );
}

export default function DashboardLayout() {
  const { user, logout, hasAnyRole } = useAuth();
  const subscriptionStatus = useSubscriptionStatus();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = hasAnyRole(...ADMIN_ROLES);
  const displayName = user?.fullName || user?.name || 'کاربر';
  const [notificationsEnabled] = useNotificationsEnabled();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [logoutLoading, setLogoutLoading] = useState(false);

  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [subscription, setSubscription] = useState(undefined);

  const menuRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    api.get('/v1/users/me/dashboard')
      .then((res) => {
        if (!active) return;
        const data = res?.data?.data || {};
        setUnreadCount(Number(data.unreadNotifications) || 0);
        setSubscription(data.subscription ?? null);
      })
      .catch(() => {
        if (!active) return;
        fetchMySubscription().then((sub) => { if (active) setSubscription(sub ?? null); }).catch(() => {});
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  useEffect(() => {
    if (!user?.id) return undefined;
    const room = `user:${user.id}`;
    subscribeRoom(room);
    const unsubscribe = subscribeRealtime((event, payload) => {
      if (event === 'notification.created') {
        setUnreadCount((current) => current + 1);
        const title = payload?.title || 'اعلان جدید';
        if (['PUBLIC_CHAT_MESSAGE', 'CHAT_MENTION', 'PROJECT_MESSAGE', 'CHAT_MESSAGE'].includes(payload?.type)) {
          toast.info(title);
        }
      } else if (event === 'notification.read') {
        if (payload?.all) setUnreadCount(0);
        else if (Array.isArray(payload?.ids)) setUnreadCount((current) => Math.max(0, current - payload.ids.length));
      }
    });
    const onNotificationUnreadChange = (event) => {
      if (typeof event?.detail === 'number') {
        if (event.detail >= 0) setUnreadCount(event.detail);
        else setUnreadCount((current) => Math.max(0, current - 1));
      }
    };
    window.addEventListener('notification-unread-changed', onNotificationUnreadChange);
    return () => {
      unsubscribe();
      unsubscribeRoom(room);
      window.removeEventListener('notification-unread-changed', onNotificationUnreadChange);
    };
  }, [user?.id, toast]);

  useEffect(() => {
    const handleClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setUserMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(event.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const openNotifications = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    setUserMenuOpen(false);
    if (!next) return;
    try {
      const data = await fetchNotifications({ page: 1, limit: 5 });
      setRecentNotifications(data.items);
      setUnreadCount((current) => current || data.items.filter((item) => !item.readAt).length);
    } catch {
      setRecentNotifications([]);
    }
  };

  const handleLogout = async () => {
    if (logoutLoading) return;
    setLogoutLoading(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(error?.message || 'خروج از حساب انجام نشد.');
    } finally {
      setLogoutLoading(false);
    }
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const q = searchTerm.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  const subStatus = subscription?.status || (subscription === null ? 'NONE' : null);
  const featureBlocked = subscriptionStatus.isExpired && !isAdmin && !isOpenWhenExpired(location.pathname);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-64 border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <SidebarContent
          user={user}
          isAdmin={isAdmin}
          onLogout={handleLogout}
          logoutLoading={logoutLoading}
        />
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="بستن منوی برنامه"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-slate-950/50"
          />
          <aside className="absolute inset-y-0 right-0 z-10 w-[min(19rem,85vw)] border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="بستن منو"
              className="absolute left-3 top-4 z-10 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="size-5" />
            </button>
            <SidebarContent
              user={user}
              isAdmin={isAdmin}
              onNavigate={() => setMobileMenuOpen(false)}
              onLogout={handleLogout}
              logoutLoading={logoutLoading}
            />
          </aside>
        </div>
      )}

      <div className="min-h-screen lg:ps-64">
        <header className="sticky top-0 z-20 flex min-h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="باز کردن منوی برنامه"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu className="size-5" />
          </button>

          <form onSubmit={handleSearch} className="relative hidden flex-1 md:block md:max-w-md">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="جست‌وجوی سراسری در اسناد و استانداردها..."
              aria-label="جست‌وجوی سراسری"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pe-3 ps-10 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </form>

          <div className="ms-auto flex items-center gap-2">
            {subStatus && (
              <Link
                to="/subscription"
                className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold sm:inline-flex ${
                  subStatus === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                <CreditCard className="size-3.5" />
                اشتراک: {SUBSCRIPTION_LABELS[subStatus] || subStatus}
              </Link>
            )}

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={openNotifications}
                aria-label="اعلان‌ها"
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {notificationsEnabled ? <Bell className="size-5" /> : <BellOff className="size-5" />}
                {unreadCount > 0 && (
                  <span className="absolute -left-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
                    {toPersianDigits(unreadCount)}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute left-0 top-full z-30 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">اعلان‌های اخیر</p>
                    <Link to="/notifications" className="text-xs font-bold text-violet-600">همه</Link>
                  </div>
                  {recentNotifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-slate-500">اعلانی وجود ندارد.</p>
                  ) : (
                    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                      {recentNotifications.map((item) => (
                        <li key={item.id} className="px-4 py-3">
                          <p className={`text-sm ${item.readAt ? 'text-slate-600 dark:text-slate-300' : 'font-bold text-slate-900 dark:text-white'}`}>{item.title}</p>
                          {item.body && <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{item.body}</p>}
                          <p className="mt-1 text-[10px] text-slate-400">{formatJalaliDate(item.createdAt)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <ThemeToggle />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => { setUserMenuOpen((v) => !v); setNotifOpen(false); }}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                aria-label="منوی کاربر"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-violet-100 text-sm font-black text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                  {displayName.trim().charAt(0) || 'U'}
                </span>
                <span className="hidden max-w-28 truncate text-xs font-bold text-slate-700 dark:text-slate-200 sm:block">{displayName}</span>
                <ChevronDown className="size-4 text-slate-400" />
              </button>
              {userMenuOpen && (
                <div className="absolute left-0 top-full z-30 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{displayName}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" dir="ltr">{user?.email || user?.phone || ''}</p>
                  </div>
                  <div className="p-1.5 text-sm">
                    <Link to="/profile" className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"><User className="size-4" /> پروفایل و تنظیمات</Link>
                    <Link to="/subscription" className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"><CreditCard className="size-4" /> اشتراک</Link>
                    {isAdmin && (
                      <Link to="/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 font-bold text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40"><ShieldCheck className="size-4" /> پنل مدیریت</Link>
                    )}
                    <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                      <LogOut className="size-4" /> خروج از حساب
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
          {featureBlocked ? <SubscriptionExpiredNotice /> : <Outlet />}
        </div>
      </div>
    </div>
  );
}
