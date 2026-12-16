export const SEARCH_UNAVAILABLE_MESSAGE =
  'جست‌وجو موقتاً در دسترس نیست، لطفاً چند لحظه بعد دوباره تلاش کنید';

export function isSearchDegraded(meta) {
  return meta?.searchEnabled === false;
}
