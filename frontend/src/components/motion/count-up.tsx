'use client';

import { useEffect, useRef, useState } from 'react';
import { formatNumber } from '@/lib/format';

/** Animates a number from its previous value when it scrolls into view. */
export function CountUp({
  value,
  format = (n: number) => formatNumber(n),
  duration = 1200,
  className,
}: {
  value: number | null | undefined;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const [display, setDisplay] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || value === null || value === undefined || !Number.isFinite(value)) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = shown.current;
    if (reduced || from === value) {
      shown.current = value;
      setDisplay(value);
      return;
    }
    let frame = 0;
    // Timed on the frames' own clock: the first frame starts the count. A start taken from performance.now() can lie
    // after a frame's timestamp, and a negative progress would show a negative number for a frame.
    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - t) ** 3;
      const current = from + (value - from) * eased;
      shown.current = current;
      setDisplay(current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [visible, value, duration]);

  if (value === null || value === undefined || !Number.isFinite(value)) {
    return (
      <span ref={ref} className={className}>
        —
      </span>
    );
  }
  return (
    <span ref={ref} className={className}>
      {format(display)}
    </span>
  );
}
