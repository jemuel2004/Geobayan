'use client';

import { createElement, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

export type RevealVariant = 'up' | 'down' | 'left' | 'right' | 'zoom' | 'fade';

/**
 * Fades/slides its content in when it scrolls into view (CSS in globals.css,
 * disabled automatically for prefers-reduced-motion).
 */
export function Reveal({
  as = 'div',
  variant = 'up',
  delay = 0,
  once = true,
  className,
  children,
}: {
  as?: 'div' | 'section' | 'li' | 'span' | 'article' | 'header' | 'p' | 'h1' | 'h2';
  variant?: RevealVariant;
  delay?: number;
  once?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.classList.add('is-visible');
            if (once) observer.disconnect();
          } else if (!once) {
            el.classList.remove('is-visible');
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [once]);

  return createElement(
    as,
    { ref, 'data-reveal': variant, className, style: { '--reveal-delay': `${delay}ms` } as CSSProperties },
    children,
  );
}
