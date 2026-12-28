import { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getMyOrderInvoice } from '../../services/market-buyer.service.js';
import { buildFinalInvoiceHtml } from '../../utils/invoiceHtml.js';

export default function InvoiceView() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const frameRef = useRef(null);

  useEffect(() => {
    getMyOrderInvoice(id)
      .then(setData)
      .catch((e) => setErr(e?.response?.data?.message || 'فاکتور رسمی برای این سفارش صادر نشده است.'));
  }, [id]);

  if (err) return <div className="text-rose-400 p-6">{err}</div>;
  if (!data) return <div className="p-6">در حال بارگذاری...</div>;

  const html = buildFinalInvoiceHtml({
    invoice: data, order: data.order, items: data.items, company: data.company,
  });

  function handlePrint() {
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex gap-2 mb-4">
        <button onClick={handlePrint} className="market-btn-primary">چاپ / دانلود PDF</button>
        <button onClick={() => nav('/market/cart')} className="text-sm text-[#8A9BB0]">بازگشت به سبد خرید</button>
      </div>
      <div ref={frameRef} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}