import api from '../utils/api.js';

export async function getMarketCategories() {
  const response = await api.get('/v1/market/categories');
  return response?.data?.data ?? [];
}

export async function listMarketProducts(params = {}) {
  const endpoint = params.q?.trim() ? '/v1/market/search' : '/v1/market/products';
  const response = await api.get(endpoint, { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}

export async function getFeaturedProducts(limit = 8) {
  const response = await api.get('/v1/market/featured', { params: { limit } });
  const items = response?.data?.data ?? [];
  return items.map((item) => ({
    ...item,
    image: item.imageUrl ?? item.image ?? null,
    bestPrice: item.price ?? item.bestPrice ?? null,
  }));
}

export async function getMarketProduct(id) {
  const response = await api.get(`/v1/market/products/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function getMarketProductListings(id) {
  const response = await api.get(`/v1/market/products/${encodeURIComponent(id)}/listings`);
  return response?.data?.data ?? [];
}

export async function getDefaultCart() {
  const response = await api.get('/v1/market/carts/default');
  return response?.data?.data;
}

export async function addToCart(cartId, listingId, quantity) {
  const response = await api.post(
    `/v1/market/carts/${encodeURIComponent(cartId)}/items`,
    { listingId, quantity },
  );
  return response?.data?.data;
}

export async function updateCartItem(cartId, itemId, quantity) {
  const response = await api.put(
    `/v1/market/carts/${encodeURIComponent(cartId)}/items/${encodeURIComponent(itemId)}`,
    { quantity },
  );
  return response?.data?.data;
}

export async function removeCartItem(cartId, itemId) {
  const response = await api.delete(
    `/v1/market/carts/${encodeURIComponent(cartId)}/items/${encodeURIComponent(itemId)}`,
  );
  return response?.data?.data;
}

export async function getMarketTerms() {
  const response = await api.get('/v1/market/terms');
  return response?.data?.data;
}

export async function createPurchaseRequest(input) {
  const response = await api.post('/v1/market/orders', input);
  return response?.data?.data;
}

export async function listMyOrders(scope = 'active', page = 1, limit = 20) {
  const response = await api.get('/v1/market/orders/my', {
    params: { scope, page, limit },
  });
  const data = response?.data?.data;
  if (Array.isArray(data)) return { items: data, total: data.length, page: 1 };
  return { items: data?.items ?? [], total: data?.total ?? 0, page: data?.page ?? 1 };
}

export async function getMyOrder(id) {
  const response = await api.get(`/v1/market/orders/${encodeURIComponent(id)}`);
  return response?.data?.data;
}

export async function mockPayOrder(id) {
  const response = await api.post(`/v1/market/orders/${encodeURIComponent(id)}/mock-pay`);
  return response?.data?.data;
}

export async function getMyOrderInvoice(id) {
  const response = await api.get(`/v1/market/orders/${encodeURIComponent(id)}/invoice`);
  return response?.data?.data;
}

export async function cancelMyOrder(id) {
  const response = await api.post(`/v1/market/orders/${encodeURIComponent(id)}/cancel`);
  return response?.data?.data;
}

export async function confirmSellerOrderDelivery(id) {
  const response = await api.put(`/v1/market/buyer/orders/${encodeURIComponent(id)}/confirm-delivery`);
  return response?.data?.data;
}

export async function payMyOrder(id) {
  const response = await api.post(`/v1/market/orders/${encodeURIComponent(id)}/pay`);
  return response?.data?.data;
}

export async function getMyStoreApplications() {
  const response = await api.get('/v1/market/store-applications/my');
  return response?.data?.data ?? [];
}

export async function submitStoreApplication(input) {
  const response = await api.post('/v1/market/store-applications', input);
  return response?.data?.data;
}

export async function updateStoreApplication(id, input) {
  const response = await api.put(
    `/v1/market/store-applications/${encodeURIComponent(id)}`,
    input,
  );
  return response?.data?.data;
}

export async function uploadStoreApplicationDocument(file) {
  const form = new FormData();
  form.append('document', file);
  const response = await api.post('/v1/market/store-applications/upload-document', form);
  return response?.data?.data;
}

export function isStoreApplicationBlocking(apps) {
  return (apps || []).some((app) =>
    ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'RESTRICTED', 'SUSPENDED'].includes(app.status),
  );
}
