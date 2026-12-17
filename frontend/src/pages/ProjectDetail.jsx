import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, MessageCircle, Send, UserPlus, Users } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  addProjectMember,
  getConversationMembership,
  getConversationMessages,
  getProjectDetail,
  leaveProjectConversation,
  rejoinProjectConversation,
  sendConversationMessage,
} from '../services/projects.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';
import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../utils/realtime.js';

const STATUS_LABELS = {
  PLANNING: 'برنامه‌ریزی',
  ACTIVE: 'در جریان',
  ON_HOLD: 'متوقف',
  COMPLETED: 'تکمیل‌شده',
  ARCHIVED: 'بایگانی‌شده',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function ProjectDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { user } = useAuth();

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [membership, setMembership] = useState(null);
  const [messages, setMessages] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationBusy, setConversationBusy] = useState(false);

  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('MEMBER');
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getProjectDetail(id);
      setProject(data);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت اطلاعات پروژه ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadMembership = useCallback(async () => {
    try {
      const data = await getConversationMembership(id);
      setMembership(data);
    } catch (err) {
      setMembership({ status: 'UNKNOWN', isMember: false });
    }
  }, [id]);

  const loadMessages = useCallback(async (cursor) => {
    setMessagesLoading(true);
    setMessagesError('');
    try {
      const data = await getConversationMessages(id, { cursor, limit: 30 });
      setMessages((current) => (cursor ? [...data.items, ...current] : data.items));
      setNextCursor(data.meta?.nextCursor ?? null);
      setHasMore(Boolean(data.meta?.hasMore));
    } catch (err) {
      setMessagesError(getErrorMessage(err, 'دریافت پیام‌های گفت‌وگو ناموفق بود.'));
    } finally {
      setMessagesLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
    loadMembership();
  }, [loadDetail, loadMembership]);

  useEffect(() => {
    if (membership?.status === 'ACTIVE') loadMessages();
    if (membership && membership.status !== 'ACTIVE') setMessages([]);
  }, [membership, loadMessages]);

  useEffect(() => {
    if (!id || membership?.status !== 'ACTIVE') return;
    subscribeRoom(`project:${id}`);
    const unsubscribe = subscribeRealtime((event) => {
      if (event === 'chat.message.created') {
        loadMessages();
      }
      if (event === 'realtime.reconnected') {
        loadMessages();
      }
    });
    return () => {
      unsubscribe();
      unsubscribeRoom(`project:${id}`);
    };
  }, [id, membership?.status, loadMessages]);

  const handleSend = async (event) => {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setMessagesError('');
    try {
      const message = await sendConversationMessage(id, draft.trim());
      setMessages((current) => [...current, message]);
      setDraft('');
    } catch (err) {
      setMessagesError(getErrorMessage(err, 'ارسال پیام ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  const handleLeave = async () => {
    setConversationBusy(true);
    try {
      await leaveProjectConversation(id);
      setMembership((prev) => ({ ...(prev || {}), status: 'LEFT', isMember: false }));
      setMessages([]);
      toast.success('از گفت‌وگوی پروژه خارج شدید.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'خروج از گفت‌وگو ناموفق بود.'));
    } finally {
      setConversationBusy(false);
    }
  };

  const handleRejoin = async () => {
    setConversationBusy(true);
    try {
      await rejoinProjectConversation(id);
      await loadMembership();
      toast.success('به گفت‌وگوی پروژه بازگشتید.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'بازگشت به گفت‌وگو ناموفق بود.'));
    } finally {
      setConversationBusy(false);
    }
  };

  const currentMember = project?.members?.find((member) => member.userId === user?.id);
  const currentRole = project?.roles?.find((role) => role.id === currentMember?.projectRole?.id || role.key === currentMember?.projectRole?.key);
  const canManageMembers = Boolean(currentRole?.permissions?.includes('project:manage_members'));

  const handleAddMember = async (event) => {
    event.preventDefault();
    setMemberError('');
    if (!memberEmail.trim()) {
      setMemberError('ایمیل همکار را وارد کنید.');
      return;
    }
    setMemberBusy(true);
    try {
      await addProjectMember(id, { email: memberEmail.trim(), roleKey: memberRole });
      toast.success('همکار به پروژه اضافه شد.');
      setMemberEmail('');
      await loadDetail();
    } catch (err) {
      setMemberError(getErrorMessage(err, 'افزودن همکار ناموفق بود.'));
    } finally {
      setMemberBusy(false);
    }
  };

  if (loading) return <LoadingState label="در حال دریافت اطلاعات پروژه..." />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!project) return <EmptyState title="پروژه یافت نشد" />;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/projects" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600">
          <ArrowRight className="size-4" /> پروژه‌های من
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">{project.name}</h1>
          <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            {STATUS_LABELS[project.status] || project.status}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{project.code}</p>
        {project.description && <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 dark:text-slate-300">{project.description}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-bold text-slate-900 dark:text-white">اطلاعات پایه</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {[
              ['نوع پروژه', project.type],
              ['استان', project.province],
              ['شهرستان', project.county],
              ['نشانی', project.address],
              ['سازمان', project.organizationName],
              ['کارفرما', project.employerName],
              ['پیمانکار', project.contractorName],
              ['سازنده', project.createdBy?.name],
              ['تاریخ شروع', project.startDate ? formatJalaliDate(project.startDate) : null],
              ['پایان مورد انتظار', project.expectedEndDate ? formatJalaliDate(project.expectedEndDate) : null],
            ].filter(([, value]) => value).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Users className="size-4" /> اعضای پروژه ({project.members.length})
          </h2>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {project.members.map((member) => (
              <div key={member.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{member.user?.name || 'کاربر بدون نام'}</p>
                  {member.user?.jobRole && <p className="text-xs text-slate-500 dark:text-slate-400">{member.user.jobRole}</p>}
                </div>
                <span className="whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {member.projectRole?.name}
                </span>
              </div>
            ))}
          </div>

          {canManageMembers ? (
            <form onSubmit={handleAddMember} className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200">
                <UserPlus className="size-4" /> افزودن همکار
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input className={inputClass} type="email" placeholder="ایمیل همکار" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} />
                <select className={inputClass} value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
                  <option value="MEMBER">عضو پروژه</option>
                  <option value="VIEWER">مشاهده‌گر</option>
                  <option value="MANAGER">مدیر پروژه</option>
                </select>
              </div>
              {memberError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{memberError}</p>}
              <Button type="submit" loading={memberBusy} className="text-xs">افزودن همکار</Button>
            </form>
          ) : (
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              افزودن همکار فقط برای مالک یا مدیر پروژه مجاز است.
            </p>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">نقش‌ها و مجوزها</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {project.roles.map((role) => (
            <div key={role.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{role.name}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{role.permissions.join(' · ')}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <MessageCircle className="size-4" /> گفت‌وگوی پروژه
        </h2>

        {!membership ? (
          <LoadingState label="در حال بررسی وضعیت عضویت در گفت‌وگو..." />
        ) : membership.status === 'ACTIVE' ? (
          <div className="mt-4 space-y-4">
            {messagesError && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{messagesError}</p>
            )}
            {hasMore && (
              <div className="flex justify-center">
                <Button type="button" variant="outline" loading={messagesLoading} onClick={() => loadMessages(nextCursor)}>
                  دریافت پیام‌های قدیمی‌تر
                </Button>
              </div>
            )}
            {messagesLoading && messages.length === 0 ? (
              <LoadingState label="در حال دریافت پیام‌ها..." />
            ) : messages.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">هنوز پیامی ثبت نشده است. اولین پیام را ارسال کنید.</p>
            ) : (
              <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                {messages.map((message) => (
                  <div key={message.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{message.sender?.name || 'کاربر بدون نام'}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{formatJalaliDate(message.createdAt)}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
                      {message.isDeleted || message.deletedAt ? 'این پیام حذف شده است.' : message.content}
                    </p>
                    {message.editedAt && <p className="mt-1 text-[11px] text-slate-400">ویرایش‌شده</p>}
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={handleSend} className="flex flex-col gap-2 sm:flex-row">
              <textarea
                rows={2}
                maxLength={10000}
                className={`${inputClass} flex-1`}
                placeholder="پیام خود را بنویسید..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button type="submit" loading={sending} disabled={!draft.trim()}>
                <Send className="size-4" /> ارسال
              </Button>
            </form>
            <div className="flex justify-end">
              <Button type="button" variant="outline" loading={conversationBusy} onClick={handleLeave} className="text-xs">
                خروج از گفت‌وگو
              </Button>
            </div>
          </div>
        ) : membership.status === 'LEFT' ? (
          <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">شما از گفت‌وگوی این پروژه خارج شده‌اید.</p>
            <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">عضویت و مجوزهای شما در پروژه برقرار است؛ بازگشت به گفت‌وگو باید توسط مالک پروژه تأیید شود.</p>
            <Button type="button" loading={conversationBusy} onClick={handleRejoin} className="text-xs">تلاش برای بازگشت به گفت‌وگو</Button>
          </div>
        ) : (
          <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            وضعیت عضویت شما در گفت‌وگو مشخص نیست. صفحه را تازه‌سازی کنید.
          </p>
        )}

        <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-3 text-xs leading-5 text-slate-500 dark:border-slate-700 dark:text-slate-400">
          یادداشت: API ثبت یادداشت، آپلود اسناد و تصاویر پروژه در بک‌اند فعلی وجود ندارد؛ این بخش‌ها در نسخه وب نمایش داده نمی‌شوند تا داده ساختگی نمایش داده نشود.
        </p>
      </section>
    </div>
  );
}
