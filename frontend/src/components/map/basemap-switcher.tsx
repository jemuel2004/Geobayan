'use client';

import clsx from 'clsx';
import { Check, Layers } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BASEMAPS, type Basemap, type BasemapId } from '@/lib/basemaps';
import { useTheme } from '@/lib/theme';

/** The small picture of a basemap, in the colors it has at the moment. */
export function BasemapThumb({ basemap, theme }: { basemap: Basemap; theme: 'light' | 'dark' }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- already small */}
      <img src={basemap.thumb[theme]} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
      {basemap.names ? (
        // Hybrid: what it adds to the photo.
        <svg viewBox="0 0 80 80" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 size-full">
          <path d="M-4 58C18 50 26 30 44 26s28-2 42-16M30 84c2-22 10-30 14-58" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="2.4" />
          <path d="M20 66h22M50 44h18" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
        </svg>
      ) : null}
    </>
  );
}

/**
 * Map control (rendered into MapLibre's top-right control stack) that opens a
 * picker of basemaps with live previews.
 */
export function BasemapSwitcher({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  /** The keyboard goes back to the button, unless it has moved on already. */
  const close = () => {
    if (panel.current?.contains(document.activeElement)) button.current?.focus();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Keep the panel inside the map on short maps (it is clipped by the map frame).
  useLayoutEffect(() => {
    if (!open || !root.current || !panel.current) return;
    const frame = root.current.closest('.maplibregl-map')?.getBoundingClientRect();
    const anchor = root.current.getBoundingClientRect();
    if (!frame) return;
    const height = panel.current.offsetHeight;
    let s = Math.min(0, frame.bottom - 8 - (anchor.top + height));
    s = Math.max(s, frame.top + 8 - anchor.top);
    setShift(s);
  }, [open]);

  const current = BASEMAPS.find((b) => b.id === value) ?? BASEMAPS[0]!;

  return (
    <div ref={root} className={clsx('relative font-sans', open && 'gb-basemap-open')}>
      <div className="gb-map-box">
        <button
          ref={button}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`Basemap: ${current.label}. Change basemap`}
          aria-expanded={open}
          title="Basemap"
          className={clsx('flex size-9 items-center justify-center rounded-xl transition pointer-coarse:size-11', open ? 'text-brand-700' : 'text-stone-700')}
        >
          <Layers className="size-[18px]" aria-hidden />
        </button>
      </div>

      {open ? (
        <div
          ref={panel}
          role="group"
          aria-label="Basemaps"
          className="absolute right-full mr-2 w-[252px] rounded-2xl bg-surface p-2 text-ink shadow-lift ring-1 ring-black/5 animate-fade-in"
          style={{ top: shift }}
        >
          <p className="px-1.5 pb-1.5 pt-0.5 text-[13px] font-semibold text-ink">Basemap</p>
          <div className="grid grid-cols-3 gap-1">
            {BASEMAPS.map((b) => {
              const selected = b.id === value;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={selected}
                  title={b.description}
                  onClick={() => {
                    onChange(b.id);
                    close();
                  }}
                  className="group flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] font-semibold leading-tight"
                >
                  <span
                    className={clsx(
                      'relative block aspect-square w-full overflow-hidden rounded-lg bg-sand-100 ring-2 transition',
                      selected ? 'ring-brand-500' : 'ring-transparent group-hover:ring-stone-300',
                    )}
                  >
                    <BasemapThumb basemap={b} theme={theme} />
                    {selected ? (
                      <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-brand-600 text-white shadow">
                        <Check className="size-3" aria-hidden />
                      </span>
                    ) : null}
                  </span>
                  <span className={selected ? 'text-brand-700' : 'text-stone-600'}>{b.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
