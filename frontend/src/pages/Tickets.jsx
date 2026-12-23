import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api.js';

export default function Tickets() {
  const navigate = useNavigate();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [tracking, setTracking] = useState('');
  const [result, setResult] = useState('');
  const [tickets, setTickets] = useState([]);

  const load = async () => {
    try {
      const res = await api.get('/tickets/my');
      setTickets(res.data?.data ?? res.data ?? []);
    } catch (e) {}
  };

  useEffect(() => { load(); }, []);

  const submit = async () => {
    try {
      const res = await api.post('/tickets', { subject, message, category: 'Other' });
      const data = res.data?.data ?? res.data;
      setResult(data?.tracking_code || data?.trackingCode || '');
      setSubject(''); setMessage('');
      load();
    } catch (e) {
      setResult(e?.response?.data?.message || 'خطا');
    }
  };

  const track = async () => {
    try {
      const res = await api.get(`/tickets/${tracking}`);
      setResult(JSON.stringify(res.data?.data ?? res.data));
    } catch (e) {
      setResult(e?.response?.data?.message || 'یافت نشد');
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-4">
      <h1 className="text-2xl font-bold">تیکت به ادمین</h1>
      <div className="space-y-2">
        <input className="w-full border rounded p-2" placeholder="موضوع" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea className="w-full border rounded p-2" placeholder="پیام" value={message} onChange={(e) => setMessage(e.target.value)} />
        <button className="bg-indigo-600 text-white px-4 py-2 rounded" onClick={submit}>ارسال تیکت</button>
      </div>
      {result && <div className="text-sm">{result}</div>}
      <div className="space-y-2">
        <input className="w-full border rounded p-2" placeholder="کد پیگیری" value={tracking} onChange={(e) => setTracking(e.target.value)} />
        <button className="bg-gray-600 text-white px-4 py-2 rounded" onClick={track}>پیگیری</button>
      </div>
      <div className="space-y-2">
        {tickets.map((t) => (
          <div key={t.id} className="border rounded p-3">
            <div className="font-bold">{t.subject}</div>
            <div className="text-sm text-gray-500">{t.status}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
