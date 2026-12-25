// Same logic as mobile/src/features/useful-links/model.ts.

/**
 * Returns the category to show. The first category is the default from the
 * very first render, so no render ever has data without a selected tab.
 */
export function resolveActiveCategoryId(categories, selectedCategoryId) {
  if (selectedCategoryId && categories.some((category) => category.key === selectedCategoryId)) {
    return selectedCategoryId;
  }
  return categories[0]?.key ?? '';
}

export function filterUsefulItems(items, categories, selectedCategoryId, search) {
  const query = search.trim().toLowerCase();
  if (query) return items.filter((item) => item.title.toLowerCase().includes(query));
  const activeCategoryId = resolveActiveCategoryId(categories, selectedCategoryId);
  if (!activeCategoryId) return [];
  return items.filter((item) => item.category === activeCategoryId);
}

export function usefulEmptyMessage(itemCount, search) {
  if (search.trim()) return 'لینکی با این عبارت پیدا نشد.';
  if (itemCount === 0) return 'هنوز لینکی روی سرور ثبت نشده است.';
  return 'سرویسی در این دسته‌بندی ثبت نشده است.';
}
