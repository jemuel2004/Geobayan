'use client';

import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useMapColors } from '@/components/map/use-map-colors';
import { useApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { useGraphics } from '@/lib/graphics';
import { useTheme } from '@/lib/theme';
import type { BoundaryProps, FeatureCollection } from '@/lib/types';
import { DAY, islandOf, LayeredIsland as Scene, LAYERS, NIGHT, type Layer } from './scene';

/**
 * One real island as the stack of layers a map is made of: boundaries, people, facilities, all from the live data. The
 * layers move apart when it appears; it can be turned by dragging or with the arrow keys. One layer can stand out
 * (active). Without data the box carries data-failed (has-[[data-failed]]:hidden).
 */
export default function LayeredIsland({ area, name, active, className }: { area: string; name: string; active: Layer | null; className?: string }) {
  const { theme } = useTheme();
  const paint = useMapColors();
  const { data: areas, error } = useApi<FeatureCollection<BoundaryProps>>(`/public/boundaries/geojson?level=barangay&parent=${area}`);
  const bbox = useMemo(() => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    const walk = (c: unknown): void => {
      if (!Array.isArray(c)) return;
      if (typeof c[0] !== 'number') return c.forEach(walk);
      const [x, y] = c as [number, number];
      [box[0], box[1], box[2], box[3]] = [Math.min(box[0]!, x), Math.min(box[1]!, y), Math.max(box[2]!, x), Math.max(box[3]!, y)];
    };
    areas?.features.forEach((f) => walk(f.geometry?.coordinates));
    return Number.isFinite(box[0]) ? box.map((v) => v.toFixed(3)).join(',') : null;
  }, [areas]);
  const { data: facilities, error: noFacilities } = useApi<FeatureCollection>(bbox && `/public/facilities/geojson?bbox=${bbox}&limit=2000`);
  const island = useMemo(() => (areas && facilities ? islandOf(areas, facilities, paint) : null), [areas, facilities, paint]);

  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<(HTMLDivElement | null)[]>([]);
  const [scene, setScene] = useState<Scene | null>(null);
  const ready = useGraphics();
  useEffect(() => {
    if (!ready) return;
    const made = new Scene(canvas.current!, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    made.onDraw = (at) =>
      at.forEach(({ x, y, open }, i) => {
        const el = names.current[i];
        if (!el) return;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.style.opacity = String(Math.max(0, open * 2 - 1));
      });
    const sizes = new ResizeObserver(([entry]) => made.resize(entry.contentRect.width, entry.contentRect.height));
    sizes.observe(box.current!);
    setScene(made);
    return () => {
      sizes.disconnect();
      made.dispose();
    };
  }, [ready]);
  useEffect(() => {
    if (scene && island) scene.show(island, theme === 'dark' ? NIGHT : DAY);
  }, [scene, island, theme]);
  useEffect(() => scene?.point(active), [scene, active]);

  const drag = useRef<{ id: number; x: number } | null>(null);
  const onPointerMove = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    scene?.turn((drag.current.x - e.clientX) * 0.35);
    drag.current.x = e.clientX;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: 8, ArrowRight: -8 }[e.key];
    if (step) {
      e.preventDefault();
      scene?.turn(step);
    } else if (e.key === 'Escape') scene?.turnBack();
  };

  const people = areas?.features.reduce((n, f) => n + (f.properties.population ?? 0), 0);
  const counts: Record<Layer, string> = {
    boundaries: `${formatNumber(areas?.features.length)} barangays`,
    population: `${formatNumber(people)} people`,
    facilities: `${formatNumber(facilities?.features.length)} mapped`,
  };
  return (
    <div
      ref={box}
      role="group"
      tabIndex={0}
      aria-label={`${name} as layers: ${LAYERS.map((l) => (island ? counts[l] : l)).join(', ')}. The arrow keys turn it.`}
      data-failed={error || noFacilities || (areas && !areas.features.length) ? '' : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        drag.current = { id: e.pointerId, x: e.clientX };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={onKeyDown}
      className={clsx('relative cursor-grab touch-pan-y select-none overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-brand-400 active:cursor-grabbing', className)}
    >
      <canvas ref={canvas} aria-hidden className={clsx('absolute inset-0 size-full transition-opacity duration-500', !island && 'opacity-0')} />
      {LAYERS.map((layer, i) => (
        <div
          key={layer}
          ref={(el) => {
            names.current[i] = el;
          }}
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 opacity-0"
        >
          <p className={clsx('flex -translate-y-1/2 items-center gap-2 pl-1.5 transition-opacity duration-300', active && active !== layer && 'opacity-40')}>
            <span className="w-3 border-t border-ink/40 sm:w-5" />
            <span className="whitespace-nowrap text-[13px] font-semibold leading-tight text-ink sm:text-sm sm:leading-tight">
              {layer[0]!.toUpperCase() + layer.slice(1)}
              <span className="tabular block text-xs font-normal text-stone-600 sm:text-[13px]">{counts[layer]}</span>
            </span>
          </p>
        </div>
      ))}
    </div>
  );
}
