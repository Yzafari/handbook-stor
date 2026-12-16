import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Send, ShieldCheck } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import { saveSafetyMessageRecord, sendSafetyMessageToBale } from '../services/safety.service.js';
import { getErrorMessage } from '../utils/api.js';

const RULES = [
  { title: 'قطع کامل و مطمئن', text: 'منبع را از هر دو سو قطع کنید و امکان وصل مجدد را با قفل و برچسب از بین ببرید.' },
  { title: 'تأیید بی‌برقی', text: 'بی‌برقی را با آشکارساز ولتاژ سالم و آزمون‌شده در نقطه کار تأیید کنید؛ به چراغ نشانگر تنها اعتماد نکنید.' },
  { title: 'ارت و اتصال کوتاه حفاظتی', text: 'پیش از کار، هادی‌ها را ارت و در صورت لزوم اتصال کوتاه کنید.' },
  { title: 'حفاظت از محدوده کار', text: 'محدوده را با نرده، برچسب و حضور نفر دوم کنترل کنید.' },
  { title: 'تجهیزات حفاظت فردی', text: 'کلاه، دستکش عایق با کلاس متناسب، لباس ضدقوس و کفش عایق الزامی است.' },
];

const CHECKLIST = [
  'مجوز کار و هماهنگی با مرکز کنترل',
  'قطع و قفل منبع از همه سوها',
  'تأیید بی‌برقی با دستگاه سالم',
  'ارت و اتصال کوتاه حفاظتی',
  'نصب حفاظ و علائم محدوده',
  'تجهیزات حفاظت فردی کامل',
];

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function Safety() {
  const toast = useToast();
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole('ADMIN', 'SUPER_ADMIN');

  const [authorName, setAuthorName] = useState('');
  const [location, setLocation] = useState('');
  const [text, setText] = useState('');
  const [video, setVideo] = useState(null);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const cleanText = text.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanName = authorName.trim();
    const cleanLocation = location.trim();

    if (!cleanText) {
      setFormError('متن پیام ایمنی الزامی است.');
      return;
    }
    if (cleanText.length > 500) {
      setFormError('متن پیام نباید بیشتر از ۵۰۰ نویسه باشد.');
      return;
    }
    if (cleanName.length > 50) {
      setFormError('نام نباید بیشتر از ۵۰ نویسه باشد.');
      return;
    }
    if (cleanLocation.length > 50) {
      setFormError('محل نباید بیشتر از ۵۰ نویسه باشد.');
      return;
    }
    if (video && video.size > 25 * 1024 * 1024) {
      setFormError('حجم ویدیو نباید بیشتر از ۲۵ مگابایت باشد.');
      return;
    }

    setSending(true);
    try {
      const results = await Promise.allSettled([
        sendSafetyMessageToBale({
          authorName: cleanName || undefined,
          location: cleanLocation || undefined,
          text: cleanText,
          video: video || undefined,
        }),
        saveSafetyMessageRecord({ text: cleanText, location: cleanLocation || undefined }),
      ]);
      if (results.every((result) => result.status === 'rejected')) {
        throw results[0].reason;
      }
      toast.success(video ? 'ویدیو و متن شما ارسال شد.' : 'پیام شما با موفقیت به تیم ایمنی رسید.');
      setAuthorName('');
      setLocation('');
      setText('');
      setVideo(null);
      if (event.target?.reset) event.target.reset();
    } catch (err) {
      setFormError(getErrorMessage(err, 'ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">پیام‌ها و اصول ایمنی</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">پیام ایمنی به تیم ایمنی و اصول کار ایمن.</p>
        </div>
        {isAdmin && (
          <Link to="/admin/safety-messages" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-violet-600 dark:border-slate-800 dark:bg-slate-900">
            بازبینی پیام‌های ایمنی (مدیر)
          </Link>
        )}
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" />
        ایمنی بر سرعت اولویت دارد. در تردید، کار را متوقف کنید و با مسئول ایمنی هماهنگ کنید.
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="size-4" /> پنج قاعده کار ایمن
          </h2>
          <ol className="mt-3 space-y-3">
            {RULES.map((rule, index) => (
              <li key={rule.title} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{index + 1}. {rule.title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{rule.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-bold text-slate-900 dark:text-white">چک‌لیست پیش از شروع کار</h2>
          <ul className="mt-3 space-y-2">
            {CHECKLIST.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" className="mt-1 size-4 accent-violet-600" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">ارسال پیام ایمنی به تیم ایمنی</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          پیام شما روی سرور دریافت و به صورت خصوصی برای تیم ایمنی در پیام‌رسان بله ارسال می‌شود.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام (اختیاری)</span>
              <input className={inputClass} maxLength={50} value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">محل یا استان (اختیاری)</span>
              <input className={inputClass} maxLength={50} value={location} onChange={(e) => setLocation(e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">متن پیام ایمنی</span>
            <textarea rows={4} maxLength={500} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} placeholder="پیام ایمنی کوتاه خود را برای همکاران بنویسید..." />
            <span className="mt-1 block text-left text-xs text-slate-400" dir="ltr">{text.length}/500</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">افزودن ویدیو (اختیاری، حداکثر ۲۵ مگابایت)</span>
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska"
              onChange={(e) => setVideo(e.target.files?.[0] ?? null)}
              className="block w-full rounded-xl border border-slate-200 p-2 text-sm dark:border-slate-700"
            />
            {video && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">فایل انتخاب‌شده: {video.name}</span>}
          </label>
          {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}
          <div className="flex justify-end">
            <Button type="submit" loading={sending}>
              <Send className="size-4" /> ارسال پیام
            </Button>
          </div>
        </form>
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-3 text-xs leading-5 text-slate-500 dark:border-slate-700 dark:text-slate-400">
          یادداشت: در نسخه موبایل، ویدیوها از کانال آپارات خوانده می‌شوند و لایک، دیدگاه و فهرست «پیام‌های اخیر» به‌صورت محلی روی دستگاه ذخیره می‌شوند. برای این بخش‌ها API سروری وجود ندارد؛ بنابراین در نسخه وب فقط ارسال واقعی پیام به تیم ایمنی و بازبینی مدیر ارائه می‌شود.
        </p>
      </section>
    </div>
  );
}
