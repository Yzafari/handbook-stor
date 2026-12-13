/**
 * سرویس «پیام ایمنی متناسب با شرح عملیات».
 *
 * فعلاً با قواعد کلیدواژه‌ای safetyMessages.ts کار می‌کند. برای جایگزینی با API
 * کافی است بدنهٔ تابع با یک درخواست شبکه عوض شود؛ امضا از الان async است تا
 * کامپوننت‌ها تغییر نکنند.
 */
import {
  SAFETY_MESSAGES,
  SAFETY_TOPIC_LABELS,
  detectSafetyTopic,
  type SafetyTopic,
} from './safetyMessages.ts';

export type SafetyAdvice = {
  topic: SafetyTopic;
  topicLabel: string;
  title: string;
  text: string;
};

/**
 * پیام ایمنی متناسب با شرح عملیات را برمی‌گرداند و برای شرح خالی null می‌دهد.
 * خروجی قطعی است: یک شرح یکسان همیشه همان پیام را می‌دهد.
 */
export async function getSafetyMessage(operationDescription: string): Promise<SafetyAdvice | null> {
  const description = operationDescription.trim();
  if (!description) return null;

  const topic = detectSafetyTopic(description);
  const message = SAFETY_MESSAGES.find((item) => item.topic === topic);
  if (!message) return null;

  return {
    topic,
    topicLabel: SAFETY_TOPIC_LABELS[topic],
    title: message.title,
    text: message.text,
  };
}
