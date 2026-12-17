/**
 * Prints a standalone HTML document through a hidden iframe, so only that
 * sheet is printed and the app itself is left alone. Same HTML as mobile.
 */
export function printInBrowser(html: string, title = 'چاپ پیام‌ها و اصول ایمنی'): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = title;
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
  setTimeout(remove, 30000);

  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();
  frameWindow.focus();
  frameWindow.print();
}
