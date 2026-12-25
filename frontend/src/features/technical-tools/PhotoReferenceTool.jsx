import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function PhotoReferenceTool({ id, title }) {
  const fileName = `${String(id || '').split('.').pop()}.png`;
  const src = `/tools/${fileName}`;

  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [dragging, setDragging] = useState(false);

  const dragStart = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const lastTap = useRef(0);
  const touchStartDistance = useRef(0);
  const touchStartScale = useRef(1);

  const reset = () => {
    setScale(1);
    setTx(0);
    setTy(0);
  };

  const openZoom = () => {
    reset();
    setOpen(true);
  };

  const closeZoom = () => {
    setOpen(false);
    reset();
  };

  const applyScale = (next) => {
    const clamped = Math.min(4, Math.max(1, next));
    setScale(clamped);
    if (clamped === 1) {
      setTx(0);
      setTy(0);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeZoom();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      setTx(dragStart.current.tx + (e.clientX - dragStart.current.x));
      setTy(dragStart.current.ty + (e.clientY - dragStart.current.y));
    };
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  const handleDoubleClick = () => {
    if (scale > 1) {
      reset();
    } else {
      applyScale(2);
    }
  };

  const handleClick = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      handleDoubleClick();
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        <span>تصویر مرجع این بخش</span>
      </div>

      <button
        type="button"
        onClick={openZoom}
        className="block w-full cursor-zoom-in rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <img
          src={src}
          alt={title}
          className="h-auto w-full object-contain"
          draggable={false}
        />
      </button>

      <p className="text-center text-xs text-slate-400 dark:text-slate-500">
        برای بزرگ‌نمایی روی تصویر کلیک کنید
      </p>
      <p className="text-right text-[10px] leading-6 text-slate-400 dark:text-slate-500">
        {`فایل تصویر: public/tools/${fileName}`}
      </p>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/95"
            onClick={(e) => {
              if (e.target === e.currentTarget && scale <= 1) closeZoom();
            }}
          >
            <button
              type="button"
              onClick={closeZoom}
              className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white"
              aria-label="بستن"
            >
              ×
            </button>

            <div
              className="flex h-full w-full items-center justify-center overflow-hidden"
              onWheel={(e) => {
                e.preventDefault();
                applyScale(scale + (e.deltaY < 0 ? 0.25 : -0.25));
              }}
            >
              <div
                style={{
                  transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
                  cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'zoom-out',
                  touchAction: 'none',
                }}
                onMouseDown={(e) => {
                  if (scale <= 1) return;
                  setDragging(true);
                  dragStart.current = { x: e.clientX, y: e.clientY, tx, ty };
                }}
                onTouchStart={(e) => {
                  const touches = e.touches;
                  if (touches.length === 2) {
                    const dx = touches[0].clientX - touches[1].clientX;
                    const dy = touches[0].clientY - touches[1].clientY;
                    touchStartDistance.current = Math.hypot(dx, dy);
                    touchStartScale.current = scale;
                  } else if (touches.length === 1) {
                    dragStart.current = { x: touches[0].clientX, y: touches[0].clientY, tx, ty };
                  }
                }}
                onTouchMove={(e) => {
                  const touches = e.touches;
                  if (touches.length === 2 && touchStartDistance.current > 0) {
                    e.preventDefault();
                    const dx = touches[0].clientX - touches[1].clientX;
                    const dy = touches[0].clientY - touches[1].clientY;
                    const dist = Math.hypot(dx, dy);
                    applyScale(touchStartScale.current * (dist / touchStartDistance.current));
                  } else if (touches.length === 1 && scale > 1) {
                    e.preventDefault();
                    setTx(dragStart.current.tx + (touches[0].clientX - dragStart.current.x));
                    setTy(dragStart.current.ty + (touches[0].clientY - dragStart.current.y));
                  }
                }}
                onTouchEnd={() => {
                  touchStartDistance.current = 0;
                }}
                onDoubleClick={handleDoubleClick}
                onClick={handleClick}
              >
                <img
                  src={src}
                  alt={title}
                  className="max-h-[85vh] max-w-[95vw] object-contain select-none"
                  draggable={false}
                />
              </div>
            </div>

            <div className="absolute bottom-8 left-0 right-0 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => applyScale(scale - 0.5)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-xl text-white"
                aria-label="کوچک‌نمایی"
              >
                −
              </button>
              <button
                type="button"
                onClick={reset}
                className="rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white"
                aria-label="بازنشانی زوم"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => applyScale(scale + 0.5)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-xl text-white"
                aria-label="بزرگ‌نمایی"
              >
                +
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default PhotoReferenceTool;
