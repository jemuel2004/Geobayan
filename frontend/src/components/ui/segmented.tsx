'use client';

import clsx from 'clsx';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Pill-shaped segmented control for switching views (e.g. Chart / Table). The white thumb glides to the chosen option;
 * until it has been measured, the chosen option paints its own background, so the first frame is never empty.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  fill = false,
}: {
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
  ariaLabel: string;
  className?: string;
  /** Stretch to the container width with equal segments. */
  fill?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  // The thumb only animates once it has been placed: mounting never shows it sliding in from the edge.
  const [glide, setGlide] = useState(false);
  const labels = options.map((o) => o.label).join('|');

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-checked="true"]');
      setThumb(on && on.offsetWidth ? { x: on.offsetLeft, w: on.offsetWidth } : null);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    const frame = requestAnimationFrame(() => setGlide(true));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, labels]);

  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={ariaLabel}
      className={clsx(fill ? 'flex w-full' : 'inline-flex', 'relative isolate rounded-full bg-sand-100 p-1 ring-1 ring-inset ring-sand-200', className)}
    >
      {thumb ? (
        <span
          aria-hidden
          className={clsx(
            'absolute inset-y-1 left-0 -z-10 rounded-full bg-raised shadow-sm',
            glide && 'transition-[transform,width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          )}
          style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }}
        />
      ) : null}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-200',
            fill ? 'flex-1 justify-center py-1.5' : 'py-1',
            value === o.value ? 'text-brand-700' : 'text-stone-500 hover:text-stone-800',
            value === o.value && !thumb && 'bg-raised shadow-sm',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
