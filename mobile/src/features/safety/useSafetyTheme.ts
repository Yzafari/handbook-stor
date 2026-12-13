import { getUi, type Ui } from '../../core/theme/gridhandUi';
import { useDesignTokens } from '../../core/theme/useDesignTokens';

export type SafetyTheme = {
  ui: Ui;
  isDark: boolean;
  isRTL: boolean;
  textAlign: 'right' | 'left';
  rowDirection: 'row' | 'row-reverse';
};

/** رنگ‌ها و جهت چیدمان مشترک کامپوننت‌های بخش ایمنی. */
export function useSafetyTheme(): SafetyTheme {
  const { isDark, isRTL, textAlign, rowDirection } = useDesignTokens();
  return { ui: getUi(isDark), isDark, isRTL, textAlign, rowDirection };
}
