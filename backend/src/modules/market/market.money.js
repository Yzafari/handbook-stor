function toCents(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) : 0;
}

function formatCents(cents) {
  return (cents / 100).toFixed(2);
}

function isRuleActiveAt(rule, now) {
  if (rule?.isActive !== true) return false;

  const current = now.getTime();

  if (rule.validFrom) {
    const from = new Date(rule.validFrom).getTime();
    if (Number.isFinite(from) && from > current) return false;
  }

  if (rule.validTo) {
    const to = new Date(rule.validTo).getTime();
    if (Number.isFinite(to) && to < current) return false;
  }

  return true;
}

function findApplicableRule(categoryId, taxRules, now) {
  const activeRules = taxRules.filter((rule) => isRuleActiveAt(rule, now));

  const categoryRule = categoryId
    ? activeRules.find((rule) => rule.categoryId && rule.categoryId === categoryId)
    : undefined;

  if (categoryRule) return categoryRule;

  return activeRules.find((rule) => !rule.categoryId) ?? null;
}

export function computeOrderTotals({ lines = [], taxRules = [], now = new Date() } = {}) {
  let itemsSubtotalCents = 0;
  let taxTotalCents = 0;
  let taxedLines = 0;

  for (const line of lines) {
    const subtotalCents = toCents(line.lineSubtotal);
    itemsSubtotalCents += subtotalCents;

    const categoryId = line.categoryId ?? line.product?.categoryId ?? null;
    const rule = findApplicableRule(categoryId, taxRules, now);

    if (!rule || rule.isExempt === true) continue;

    const rateBp = Number(rule.rateBp) || 0;
    const lineTaxCents = Math.round((subtotalCents * rateBp) / 10000);

    taxTotalCents += lineTaxCents;
    taxedLines += 1;
  }

  const taxNote = taxedLines > 0
    ? 'مالیات بر اساس نرخ‌های فعال محاسبه شده است'
    : 'مالیاتی برای اقلام این سبد اعمال نمی‌شود';

  return {
    itemsSubtotal: formatCents(itemsSubtotalCents),
    taxTotal: formatCents(taxTotalCents),
    taxNote,
  };
}

/**
 * Converts a store's commission percentage (Decimal(5,2), e.g. 5.00) to basis
 * points (500) as stored on MarketSellerOrder. Negative or non-numeric rates
 * mean "no commission"; anything above 100% is clamped.
 */
export function commissionRateBpFromPercent(value) {
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.min(10000, Math.round(percent * 100));
}

export function normalizeIranPhone(phone) {
  const cleaned = String(phone).replace(/[^0-9]/g, '');

  if (cleaned.startsWith('98') && cleaned.length === 12) return { ok: true, value: '0' + cleaned.slice(2) };
  if (cleaned.startsWith('9') && cleaned.length === 10) return { ok: true, value: '0' + cleaned };
  if (cleaned.startsWith('09') && cleaned.length === 11) return { ok: true, value: cleaned };

  return { ok: false, value: null };
}
