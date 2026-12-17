// Plan feature policy.
//
// Owner policy: no feature is locked unless a plan explicitly declares its
// `features` list. An empty list means "default open" (all features allowed),
// which preserves the current behavior for every existing plan.
export const FEATURES = {
  TECHNICAL_TOOLS: 'technical_tools',
  STANDARDS: 'standards',
  SEARCH: 'search',
  PROJECTS: 'projects',
  NOTEBOOK: 'notebook',
  SAFETY: 'safety',
  MARKET_PURCHASE: 'market_purchase',
  BILL_PAYMENT: 'bill_payment',
  OPPORTUNITIES: 'opportunities',
};

export const FEATURE_VALUES = Object.values(FEATURES);

export const FEATURE_LABELS = {
  [FEATURES.TECHNICAL_TOOLS]: 'ابزارهای فنی',
  [FEATURES.STANDARDS]: 'استانداردها و اسناد',
  [FEATURES.SEARCH]: 'جست‌وجو',
  [FEATURES.PROJECTS]: 'پروژه‌ها',
  [FEATURES.NOTEBOOK]: 'دفترچه فنی',
  [FEATURES.SAFETY]: 'ایمنی',
  [FEATURES.MARKET_PURCHASE]: 'خرید از بازار',
  [FEATURES.BILL_PAYMENT]: 'پرداخت قبض',
  [FEATURES.OPPORTUNITIES]: 'فرصت‌های شغلی',
};

export function normalizePlanFeatures(features) {
  if (!Array.isArray(features)) return [];
  return [...new Set(features.filter((item) => FEATURE_VALUES.includes(item)))];
}
