export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildFinalInvoiceHtml({ invoice, order, items, company }) {
  const c = company || {};
  const rows = (items || []).map((it, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${escapeHtml(it.productName)}</td>
      <td>${escapeHtml(it.brand || '-')}</td>
      <td>${escapeHtml(it.modelCode || it.variantTitle || '-')}</td>
      <td>${Number(it.qty || 0).toLocaleString('fa-IR')}</td>
      <td>${Number(it.priceToman || 0).toLocaleString('fa-IR')}</td>
      <td>${Number(it.lineTotalToman || 0).toLocaleString('fa-IR')}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>فاکتور فروش رسمی</title>
<style>
  body { font-family: Tahoma, Arial, sans-serif; background: #f7f4ec; margin: 0; padding: 24px; color: #1f2937; }
  .frame { border: 1.5px solid #b8a97a; border-radius: 14px; padding: 24px; background: #fff; position: relative; overflow: hidden; }
  .watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 72px; color: rgba(0,0,0,0.05); transform: rotate(-30deg); pointer-events: none; }
  h1 { text-align: center; font-weight: bold; }
  table { width: 100%; border-collapse: collapse; border: 1px solid #c8bd9b; }
  th, td { border: 1px solid #c8bd9b; padding: 6px; text-align: right; }
  th { background: #efe6cb; }
  .totals { margin-top: 12px; }
  .bold { font-weight: bold; }
  .big { font-size: 18px; }
  .footer { margin-top: 24px; font-size: 12px; color: #555; text-align: center; }
</style>
</head>
<body>
  <div class="watermark">هندبوک توزیع</div>
  <div class="frame">
    <div style="text-align:center;margin-bottom:12px;">
      <div style="font-weight:bold;font-size:20px;">${escapeHtml(c.companyName || 'نرم‌افزار هندبوک توزیع')}</div>
      <div style="font-size:12px;">${escapeHtml(c.address || '')}</div>
      <div style="font-size:12px;">تلفن: ${escapeHtml(c.phone || '')} | ایمیل: ${escapeHtml(c.email || '')}</div>
      <div style="font-size:12px;">شناسه ملی: ${escapeHtml(c.nationalId || '-')} | کد اقتصادی: ${escapeHtml(c.economicCode || '-')}</div>
    </div>
    <h1>فاکتور فروش رسمی</h1>
    <div style="display:flex;justify-content:space-between;margin:12px 0;">
      <div>شماره فاکتور: <b>${escapeHtml(invoice.invoiceCode)}</b></div>
      <div>شناسه سیستمی: <b>${escapeHtml(invoice.systemUid)}</b></div>
    </div>
    <div style="display:flex;justify-content:space-between;margin:12px 0;">
      <div>تاریخ: <b>${escapeHtml(invoice.jalaliDate)} — ساعت: ${escapeHtml(invoice.time)}</b></div>
      <div>وضعیت پرداخت: <b>پرداخت‌شده</b></div>
    </div>
    <div style="margin:12px 0;">
      <div>خریدار: <b>${escapeHtml(order?.buyerName)}</b></div>
      <div>تلفن: ${escapeHtml(order?.buyerPhone)}</div>
      <div>آدرس: ${escapeHtml(order?.address)}</div>
      <div>کد ملی: ${escapeHtml(order?.nationalId || '-')}</div>
      <div>توضیحات: ${escapeHtml(order?.note || '-')}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ردیف</th>
          <th>نام کالا</th>
          <th>برند</th>
          <th>مدل</th>
          <th>تعداد</th>
          <th>قیمت واحد (تومان)</th>
          <th>جمع ردیف (تومان)</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
    <div class="totals">
      <div>جمع کالاها: ${Number(invoice.subtotalToman || 0).toLocaleString('fa-IR')} تومان</div>
      <div>تخفیف: ${Number(invoice.discountToman || 0).toLocaleString('fa-IR')} تومان</div>
      <div>مالیات بر ارزش افزوده: ${Number(invoice.vatToman || 0).toLocaleString('fa-IR')} تومان</div>
      <div>هزینه ارسال: ${Number(invoice.shippingToman || 0).toLocaleString('fa-IR')} تومان</div>
      <div class="bold big">مبلغ نهایی قابل پرداخت: ${Number(invoice.totalToman || 0).toLocaleString('fa-IR')} تومان</div>
      <div>مبلغ به حروف: ${escapeHtml(invoice.totalTomanWords)}</div>
    </div>
    <div style="margin-top:12px;">
      مبلغ فوق در تاریخ ${escapeHtml(invoice.paidAtJalali || invoice.jalaliDate + ' ' + invoice.time)} از طریق ${escapeHtml(invoice.paymentMethod || 'sandbox')} با شماره پیگیری ${escapeHtml(invoice.paymentReference || '-')} دریافت شد.
    </div>
    <div style="margin-top:12px;">
      <b>تعهدات فروشنده (هندبوک توزیع):</b> تحویل کالا مطابق مشخصات و در زمان مقرر.
    </div>
    <div style="margin-top:8px;">
      <b>تعهدات خریدار:</b> پرداخت مبلغ و دریافت کالا در زمان تحویل.
    </div>
    <div style="margin-top:8px;">
      شرایط بازگشت و تعویض کالا: ۷ روز کاری.
    </div>
    <div style="margin-top:16px;display:flex;justify-content:space-between;">
      <div>محل مهر/امضای الکترونیکی هندبوک توزیع</div>
      <div>محل امضای خریدار</div>
    </div>
    <div style="margin-top:12px;">
      کد رهگیری سفارش: ${escapeHtml(order?.code)} | شماره پشتیبانی: ${escapeHtml(c.supportPhone || '08346524465')}
    </div>
    <div class="footer">
      این فاکتور به‌صورت الکترونیکی صادر شده و بدون مهر و امضا نیز معتبر است. هرگونه تغییر در این سند بدون ثبت در سیستم بی‌اعتبار است.
    </div>
  </div>
</body>
</html>`;
}