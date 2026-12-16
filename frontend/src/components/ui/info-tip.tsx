'use client';

import clsx from 'clsx';
import { Info } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/** Room between the box and the edges of the window. */
const MARGIN = 12;

/**
 * A small (i) right after a text, with the explanation on pointing, focus or tap: the page stays short and the details
 * one step away. The box lies above everything (the browser's top layer) and always inside the window, so neither a card
 * nor the edge of a phone cuts it off.
 */
export function InfoTip({ children, label = 'More information', className }: { children: ReactNode; label?: string; className?: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const closing = useRef(0);
  const [open, setOpen] = useState(false);

  const show = () => {
    window.clearTimeout(closing.current);
    setOpen(true);
  };
  const hide = () => {
    window.clearTimeout(closing.current);
    closing.current = window.setTimeout(() => setOpen(false), 120);
  };
  useEffect(() => () => window.clearTimeout(closing.current), []);
  // A finger has no "away": on touch screens a tap opens the box and a tap elsewhere closes it.
  const withMouse = (act: () => void) => (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') act();
  };

  useLayoutEffect(() => {
    const tip = box.current;
    const at = button.current;
    if (!open || !tip || !at) return;
    tip.showPopover?.();
    const place = () => {
      const from = at.getBoundingClientRect();
      if (from.bottom < 0 || from.top > window.innerHeight) return setOpen(false);
      const { offsetWidth: width, offsetHeight: height } = tip;
      const right = document.documentElement.clientWidth - MARGIN - width;
      tip.style.left = `${Math.max(MARGIN, Math.min(from.left + (from.width - width) / 2, right))}px`;
      tip.style.top = `${from.bottom + height + MARGIN <= window.innerHeight ? from.bottom : Math.max(MARGIN, from.top - height)}px`;
    };
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // in a dialog only the box closes
      setOpen(false);
    };
    const onPress = (e: PointerEvent) => {
      if (!at.contains(e.target as Node) && !tip.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      window.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
      tip.hidePopover?.();
    };
  }, [open]);

  return (
    // The icon's room in the line is a padding and a no-break space (in this order): it stays with the last word.
    <span className={clsx('relative pl-4', className)} onPointerEnter={withMouse(show)} onPointerLeave={withMouse(hide)}>
      {'\u00a0'}
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-describedby={id}
        onFocus={show}
        onBlur={hide}
        onClick={show}
        // A 16px icon with a 32px tap area around it, 40px for fingers.
        className="absolute -right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-stone-400 transition hover:text-brand-600 focus-visible:outline-offset-[-4px] pointer-coarse:-right-3 pointer-coarse:p-3"
      >
        <Info className="size-4" />
      </button>
      <span
        ref={box}
        id={id}
        role="tooltip"
        popover="manual"
        className={clsx(
          'fixed inset-auto z-50 m-0 w-64 max-w-[calc(100vw-24px)] overflow-visible whitespace-normal rounded-xl border-0 bg-brand-950 px-3 py-2 text-left font-sans text-xs font-normal leading-relaxed tracking-normal text-white/90 shadow-lift [animation:fade-in_150ms_ease-out_both] dark:ring-1 dark:ring-stone-300',
          !open && 'hidden',
        )}
      >
        {children}
      </span>
    </span>
  );
}
