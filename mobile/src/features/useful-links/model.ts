export type UsefulCategory = { key: string; label: string };
export type UsefulItemLike = { title: string; category: string };

/**
 * Returns the category to show. The first category is the default from the
 * very first render, so no render ever has data without a selected tab.
 */
export function resolveActiveCategoryId(
  categories: UsefulCategory[],
  selectedCategoryId: string,
): string {
  if (selectedCategoryId && categories.some((category) => category.key === selectedCategoryId)) {
    return selectedCategoryId;
  }
  return categories[0]?.key ?? '';
}

export function filterUsefulItems<T extends UsefulItemLike>(
  items: T[],
  categories: UsefulCategory[],
  selectedCategoryId: string,
  search: string,
): T[] {
  const query = search.trim().toLowerCase();
  if (query) return items.filter((item) => item.title.toLowerCase().includes(query));
  const activeCategoryId = resolveActiveCategoryId(categories, selectedCategoryId);
  if (!activeCategoryId) return [];
  return items.filter((item) => item.category === activeCategoryId);
}

export function usefulEmptyMessage(itemCount: number, search: string): string {
  if (search.trim()) return 'لینکی با این عبارت پیدا نشد.';
  if (itemCount === 0) return 'هنوز لینکی روی سرور ثبت نشده است.';
  return 'سرویسی در این دسته‌بندی ثبت نشده است.';
}

/**
 * The app pins Yoga to LTR and builds RTL layouts with explicit row-reverse
 * styles. A horizontal ScrollView in that base always starts at the left edge.
 * Mirror the strip and each tab in RTL so the strip starts at the right edge
 * and the first tab is visible without scrolling. In LTR nothing is mirrored.
 */
export function tabMirrorStyle(isRTL: boolean): { transform: Array<{ scaleX: number }> } | undefined {
  return isRTL ? { transform: [{ scaleX: -1 }] } : undefined;
}
