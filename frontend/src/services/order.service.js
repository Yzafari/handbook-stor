import api, { unwrap } from '../utils/api.js';

// Admin order responses nest items under sellerOrders; the table and modal in
// MarketOrders.jsx work with a flat list and the itemsSubtotal name.
function normalizeAdminOrder(order) {
  if (!order) return null;
  const items = (order.sellerOrders ?? []).flatMap((sellerOrder) =>
    (sellerOrder.items ?? []).map((item) => ({
      ...item,
      title: item.productName,
      lineTotal: item.lineSubtotal,
    })),
  );
  return { ...order, items, subtotal: order.itemsSubtotal };
}

export async function fetchAdminOrders(params) {
  const response = await api.get('/v1/market/admin/orders', { params });
  const data = response.data?.data;
  const items = Array.isArray(data) ? data : data?.items ?? [];
  return { items: items.map(normalizeAdminOrder), meta: response.data?.meta ?? {} };
}

export async function fetchAdminOrder(id) {
  const order = await unwrap(
    api.get(`/v1/market/admin/orders/${encodeURIComponent(id)}`),
  );
  return normalizeAdminOrder(order);
}

export async function setAdminOrderShipping(id, { shippingTotal }) {
  return unwrap(
    api.put(`/v1/market/admin/orders/${encodeURIComponent(id)}/shipping`, { shippingTotal }),
  );
}

export async function rejectAdminOrder(id, reason) {
  return unwrap(
    api.post(`/v1/market/admin/orders/${encodeURIComponent(id)}/reject`, { reason }),
  );
}