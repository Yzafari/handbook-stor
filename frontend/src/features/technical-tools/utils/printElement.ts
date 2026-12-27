/**
 * Prints a live DOM element as a PDF through a hidden iframe. The node is
 * cloned together with the app stylesheets, so the PDF keeps the same layout,
 * fonts and values as the screen, without extra blank space.
 */
export function printElementToPdf(element: HTMLElement | null, title = 'گزارش'): void {
  if (!element) throw new Error('محتوای قابل چاپ پیدا نشد.');

  const clone = element.cloneNode(true) as HTMLElement;

  // Copy live form values into the clone so controlled inputs keep their text.
  const liveFields = element.querySelectorAll('input, select, textarea');
  const cloneFields = clone.querySelectorAll('input, select, textarea');
  liveFields.forEach((live, index) => {
    const target = cloneFields[index] as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined;
    if (!target) return;
    if (live instanceof HTMLInputElement) {
      target.setAttribute('value', live.value);
      if (live.type === 'checkbox' || live.type === 'radio') {
        if (live.checked) target.setAttribute('checked', 'checked');
        else target.removeAttribute('checked');
      }
    } else if (live instanceof HTMLSelectElement) {
      Array.from(live.options).forEach((option, optionIndex) => {
        const cloneOption = (target as HTMLSelectElement).options[optionIndex];
        if (!cloneOption) return;
        if (option.selected) cloneOption.setAttribute('selected', 'selected');
        else cloneOption.removeAttribute('selected');
      });
      target.setAttribute('data-print-value', live.options[live.selectedIndex]?.text ?? live.value);
    } else if (live instanceof HTMLTextAreaElement) {
      target.textContent = live.value;
    }
  });

  // Remove interactive-only controls from the printed copy.
  clone.querySelectorAll('.no-print, button, [data-no-print]').forEach((node) => node.remove());

  // Collect current page styles (dev uses injected <style>, build uses <link>).
  const styles: string[] = [];
  document.querySelectorAll('style').forEach((style) => {
    styles.push(style.outerHTML);
  });
  document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    styles.push(link.outerHTML);
  });

  const base = document.querySelector('base');
  const baseHref = base?.getAttribute('href') ?? `${window.location.origin}/`;

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <base href="${baseHref}" />
  <title>${title}</title>
  ${styles.join('\n')}
  <style>
    @page { size: A4; margin: 8mm; }
    html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
    body { font-family: "Vazirmatn", Tahoma, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #print-root { width: 100% !important; max-width: none !important; }
    #print-root * { max-height: none !important; overflow: visible !important; }
    #print-root .overflow-x-auto, #print-root .overflow-auto { overflow: visible !important; }
    #print-root table { width: 100%; page-break-inside: auto; }
    #print-root tr, #print-root article, #print-root li { page-break-inside: avoid; break-inside: avoid; }
    #print-root pre { white-space: pre-wrap; word-break: break-word; }
    #print-root input, #print-root select, #print-root textarea {
      border-color: #cbd5e1 !important;
      background: #ffffff !important;
      color: #0f172a !important;
    }
    .dark #print-root, #print-root { color: #000000 !important; background: #ffffff !important; }
    /* Print/PDF output: every value is pure black and bold, like the titles. */
    #print-root, #print-root * { color: #000000 !important; }
    #print-root p, #print-root span, #print-root div, #print-root li, #print-root dt, #print-root dd,
    #print-root th, #print-root td, #print-root pre, #print-root label {
      font-weight: 700 !important;
    }
    #print-root h1, #print-root h2, #print-root h3 { font-weight: 900 !important; }
    #print-root .no-print { display: none !important; }
  </style>
</head>
<body>
  <div id="print-root" dir="rtl">${clone.outerHTML}</div>
</body>
</html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = title;
  // Lay the frame out at A4 width off-screen so print media queries and
  // responsive grid classes match a real printed page.
  frame.style.cssText =
    'position:fixed;top:0;left:-10000px;width:210mm;height:297mm;border:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(frame);

  const remove = () => frame.parentNode?.removeChild(frame);
  const frameWindow = frame.contentWindow;
  const frameDocument = frameWindow?.document;
  if (!frameWindow || !frameDocument) {
    remove();
    throw new Error('مرورگر اجازهٔ ساخت پنجرهٔ چاپ را نداد.');
  }

  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();

  const printNow = () => {
    try {
      frameWindow.focus();
      frameWindow.print();
    } finally {
      setTimeout(remove, 1500);
    }
  };

  const fontsReady = (frameDocument as Document & { fonts?: FontFaceSet }).fonts?.ready;
  const wait = new Promise<void>((resolve) => {
    if (fontsReady) fontsReady.then(() => resolve(), () => resolve());
    else resolve();
  });
  const images = Array.from(frameDocument.images ?? []);
  const imagesReady = Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) resolve();
          else {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }
        })
    )
  );
  void Promise.all([wait, imagesReady]).then(() => {
    requestAnimationFrame(() => printNow());
  });
  setTimeout(() => {
    if (frame.isConnected) printNow();
  }, 3000);
}
