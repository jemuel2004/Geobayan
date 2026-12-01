'use client';

import clsx from 'clsx';
import { Check, Layers } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BASEMAPS, type BasemapId } from '@/lib/basemaps';

/**
 * Map control (rendered into MapLibre's top-right control stack) that opens a
 * picker of basemaps with live previews.
 */
export function BasemapSwitcher({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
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
      {/* White frame on a wrapper: MapLibre's control CSS re-colors buttons on hover. */}
      <div className="rounded-[4px] bg-white shadow-[0_0_0_2px_rgba(0,0,0,0.1)]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`Basemap: ${current.label}. Change basemap`}
          aria-expanded={open}
          aria-haspopup="menu"
          title="Basemap"
          className={clsx('flex size-[29px] items-center justify-center rounded-[4px] transition pointer-coarse:size-10', open ? 'text-brand-700' : 'text-[#333]')}
        >
          <Layers className="size-[17px]" aria-hidden />
        </button>
      </div>

      {open ? (
        <div
          ref={panel}
          role="menu"
          aria-label="Basemaps"
          className="absolute right-full mr-2 w-[252px] rounded-2xl bg-white p-2 text-ink shadow-lift ring-1 ring-black/5 animate-fade-in"
          style={{ top: shift }}
        >
          <p className="px-1.5 pb-1.5 pt-0.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">Basemap</p>
          <div className="grid grid-cols-3 gap-1">
            {BASEMAPS.map((b) => {
              const selected = b.id === value;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  title={b.description}
                  onClick={() => {
                    onChange(b.id);
                    setOpen(false);
                  }}
                  className="group flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] font-semibold leading-tight"
                >
                  <span
                    className={clsx(
                      'relative block aspect-square w-full overflow-hidden rounded-lg bg-sand-100 ring-2 transition',
                      selected ? 'ring-brand-500' : 'ring-transparent group-hover:ring-stone-300',
                    )}
                  >
                    {b.thumb.map((src) => (
                      // eslint-disable-next-line @next/next/no-img-element -- a map tile
                      <img key={src} src={src} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
                    ))}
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
