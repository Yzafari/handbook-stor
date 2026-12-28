import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { buildInvoiceCode, buildSystemUid } from '../../utils/codes.js';
import { numberToPersianWords } from '../../utils/numberToPersianWords.js';
import { getJalaliParts } from '../../utils/jalali.js';

function toInt(value) {
  if (value === null || value === undefined) return 0;
  return Math.round(Number(value));
}

export async function issueInvoiceForOrder(tx, order) {
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.');
  // payment status derived from order status PAID
  if (order.status !== 'PAID') {
    throw new AppError(400, 'ORDER_NOT_PAID', 'فاکتور رسمی فقط پس از پرداخت موفق صادر می‌شود.');
  }
  const existing = await tx.marketInvoice.findUnique({ where: { orderId: order.id } });
  if (existing) return existing;

  const now = new Date();
  const { year: jy, jalaliDate, time } = getJalaliParts(now);
  const count = await tx.marketInvoice.count({ where: { invoiceCode: { startsWith: `INV-${jy}-` } } });
  const invoiceCode = buildInvoiceCode(jy, count + 1);
  const systemUid = buildSystemUid(order.orderNumber);

  const subtotal = toInt(order.itemsSubtotal);
  const tax = toInt(order.taxTotal);
  const shipping = toInt(order.shippingTotal);
  const discount = 0;
  const total = toInt(order.grandTotal !== null && order.grandTotal !== undefined ? order.grandTotal : order.itemsSubtotal);

  const invoice = await tx.marketInvoice.create({
    data: {
      orderId: order.id,
      invoiceCode,
      systemUid,
      jalaliDate,
      time,
      subtotalToman: subtotal,
      discountToman: discount,
      vatToman: tax,
      shippingToman: shipping,
      totalToman: total,
      totalTomanWords: numberToPersianWords(total) + ' تومان',
      paymentStatus: 'PAID',
      paymentMethod: 'sandbox',
      paymentReference: order.paymentRefId || null,
      paidAtJalali: order.paidAt ? `${jalaliDate} ${time}` : null,
    },
  });
  return invoice;
}

export async function getInvoiceForOrder(orderId, isAdmin = false) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
    include: { sellerOrders: { include: { items: true, store: true } }, buyer: true },
  });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.');
  const invoice = await prisma.marketInvoice.findUnique({ where: { orderId } });
  if (!invoice) throw new AppError(400, 'INVOICE_NOT_ISSUED', 'فاکتور رسمی برای این سفارش صادر نشده است.');

  const company = await prisma.marketCompanySettings.findUnique({ where: { id: 1 } });
  const companyData = company ? {
    companyName: company.companyName,
    address: company.address,
    phone: company.phone,
    email: company.email,
    website: company.website,
    nationalId: company.nationalId,
    economicCode: company.economicCode,
    supportPhone: company.supportPhone,
  } : { companyName: 'نرم‌افزار هندبوک توزیع', supportPhone: '08346524465' };

  const items = (order.sellerOrders ?? []).flatMap((so) =>
    (so.items ?? []).map((item) => ({
      productName: item.productName,
      brand: null,
      modelCode: null,
      variantTitle: null,
      qty: item.quantity,
      priceToman: toInt(item.unitPrice),
      lineTotalToman: toInt(item.lineSubtotal),
    }))
  );

  return {
    ...invoice,
    order: {
      code: order.orderNumber,
      buyerName: order.buyer?.name || 'خریدار',
      buyerPhone: order.buyerPhone,
      address: order.shipAddress,
      nationalId: null,
      note: order.buyerNote,
    },
    items,
    company: companyData,
    // admin-only store details
    ...(isAdmin ? { stores: (order.sellerOrders ?? []).map((so) => ({ id: so.storeId, name: so.storeName, code: so.storeCode })) } : {}),
  };
}