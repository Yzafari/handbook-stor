import { Platform } from 'react-native';
import * as Print from 'expo-print';

/**
 * چاپ یا ذخیرهٔ PDF برگهٔ ایمنی.
 *
 * موبایل: پنجرهٔ چاپ سیستم با expo-print.
 * وب: پنجرهٔ چاپ مرورگر روی یک iframe مخفی؛ فقط همین سند چاپ می‌شود، نه کل صفحهٔ اپ.
 */
export async function printSafetySheet(html: string): Promise<void> {
  if (Platform.OS === 'web') {
    printInBrowser(html);
    return;
  }
  await Print.printAsync({ html });
}

function printInBrowser(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'چاپ پیام‌ها و اصول ایمنی';
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);

  const remove = () => frame.parentNode?.removeChild(frame);
  const frameWindow = frame.contentWindow;
  const frameDocument = frameWindow?.document;
  if (!frameWindow || !frameDocument) {
    remove();
    throw new Error('مرورگر اجازهٔ ساخت پنجرهٔ چاپ را نداد.');
  }

  frameWindow.addEventListener('afterprint', remove, { once: true });
  // مرورگرهایی که رویداد afterprint را نمی‌فرستند، iframe را بعد از این مهلت پاک می‌کنند.
  setTimeout(remove, 30000);

  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();
  frameWindow.focus();
  frameWindow.print();
}
