/**
 * ساخت HTML پلیر ویدیوی مستقیم و اعتبارسنجی لینک. Pure module.
 */
import { escapeHtml } from '../technical-tools/utils/reportHtml.ts';

/** فقط لینک‌های http/https پذیرفته می‌شوند تا آدرس‌هایی مثل javascript: وارد پلیر نشوند. */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+/i.test(value.trim());
}

/**
 * HTML پلیر برای WebView موبایل: تگ video با کنترل‌های استاندارد، بدون تبلیغات و
 * ویدیوهای پیشنهادی آپارات. شروع پخش و خطای پخش به اپ گزارش می‌شود.
 */
export function buildVideoHtml(url: string, poster?: string): string {
  const posterAttribute = poster && isHttpUrl(poster) ? ` poster="${escapeHtml(poster)}"` : '';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<meta name="referrer" content="no-referrer" />
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  video { width: 100%; height: 100%; object-fit: contain; background: #000; }
</style>
</head>
<body>
<video controls autoplay playsinline preload="auto" src="${escapeHtml(url)}"${posterAttribute}></video>
<script>
  var player = document.querySelector('video');
  player.addEventListener('playing', function () {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('playing');
  });
  player.addEventListener('error', function () {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('error');
  });
</script>
</body>
</html>`;
}
