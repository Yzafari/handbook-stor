export const NOTEBOOK_CATEGORIES = [
  { value: 'TECHNICAL_REPORTS', label: 'گزارش‌های فنی', tone: 'cyan' },
  { value: 'ENGINEERING_CALCULATIONS', label: 'محاسبات مهندسی', tone: 'blue' },
  { value: 'FIELD_EXPERIENCE', label: 'تجربیات اجرایی', tone: 'amber' },
  { value: 'SAFETY_NOTES', label: 'نکات ایمنی', tone: 'red' },
  { value: 'IDEAS_REMINDERS', label: 'ایده‌ها و یادآوری‌ها', tone: 'violet' },
];

export const DEFAULT_CATEGORY = 'TECHNICAL_REPORTS';

export function getCategory(value) {
  return NOTEBOOK_CATEGORIES.find((item) => item.value === value) || NOTEBOOK_CATEGORIES[0];
}

export function categoryLabel(value) {
  return getCategory(value).label;
}

export const CATEGORY_BADGE_CLASS = {
  cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-500/20 dark:bg-cyan-950/50 dark:text-cyan-300',
  blue: 'bg-blue-50 text-blue-700 ring-blue-500/20 dark:bg-blue-950/50 dark:text-blue-300',
  amber: 'bg-amber-50 text-amber-700 ring-amber-500/20 dark:bg-amber-950/50 dark:text-amber-300',
  red: 'bg-red-50 text-red-700 ring-red-500/20 dark:bg-red-950/50 dark:text-red-300',
  violet: 'bg-violet-50 text-violet-700 ring-violet-500/20 dark:bg-violet-950/50 dark:text-violet-300',
};
