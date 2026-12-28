export const PLACEHOLDER_PRODUCT_IMAGE = '/photos/placeholder.png';

/** Resolves a stored product image path (e.g. "photos/mcb.png") to a browser URL. */
export function resolveProductImageUrl(image) {
  if (!image) return PLACEHOLDER_PRODUCT_IMAGE;
  if (/^https?:\/\//i.test(image)) return image;
  const clean = String(image).replace(/^\/+/, '');
  if (clean.startsWith('uploads/') || clean.startsWith('photos/')) return `/${clean}`;
  return `/photos/${clean}`;
}
