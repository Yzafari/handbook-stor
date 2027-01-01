import { useState } from 'react';
import api, { getErrorMessage } from '../../utils/api';
import Button from '../ui/Button';
import Input from '../ui/Input';

// Guest ticket form shown on the login and forgot-password pages. It calls the
// public POST /tickets endpoint so a user who cannot sign in can still reach
// the admins and super admins.
export default function SupportTicketForm({ defaultContact = '', onClose }) {
  const [contact, setContact] = useState(defaultContact);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (subject.trim().length < 3) { setError('موضوع را وارد کنید.'); return; }
    if (message.trim().length < 5) { setError('متن پیام را کامل بنویسید.'); return; }
    setSending(true);
    try {
      const response = await api.post('/tickets', {
        subject: subject.trim(),
        message: message.trim(),
        category: 'Login',
        guest_identifier: contact.trim(),
      });
      const data = response?.data?.data ?? response?.data ?? {};
      setResult({ trackingCode: data.tracking_code || data.trackingCode || '' });
    } catch (err) {
      setError(getErrorMessage(err, 'ارسال تیکت انجام نشد. دوباره تلاش کنید.'));
    } finally {
      setSending(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
        <p>تیکت شما برای ادمین و مدیر ارشد ارسال شد. پاسخ در بخش تیکت‌ها نمایش داده می‌شود.</p>
        {result.trackingCode && (
          <p className="font-bold">کد پیگیری: <span dir="ltr">{result.trackingCode}</span></p>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className="font-medium underline">بستن</button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4" noValidate>
      <p className="text-sm font-bold text-gray-800">ارسال تیکت به ادمین و مدیر ارشد</p>
      <p className="text-xs leading-6 text-gray-500">
        اگر نمی‌توانید وارد شوید، مشکل خود را بنویسید تا ادمین یا مدیر ارشد آن را بررسی کند.
      </p>
      {error && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
      <Input
        id="ticket-contact"
        label="شماره موبایل یا ایمیل (برای پیگیری)"
        placeholder="09xxxxxxxxx"
        value={contact}
        onChange={(e) => setContact(e.target.value)}
      />
      <Input
        id="ticket-subject"
        label="موضوع"
        placeholder="مثلاً مشکل در ورود"
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
      />
      <div>
        <label htmlFor="ticket-message" className="mb-1 block text-sm font-medium text-gray-700">متن پیام</label>
        <textarea
          id="ticket-message"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="مشکل ورود خود را توضیح دهید."
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-brand-500"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" loading={sending}>ارسال تیکت</Button>
        {onClose && (
          <button type="button" onClick={onClose} className="text-sm text-gray-500 hover:text-gray-700">انصراف</button>
        )}
      </div>
    </form>
  );
}
