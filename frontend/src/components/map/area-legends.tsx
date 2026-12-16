'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { formatNumber } from '@/lib/format';
import { usePublicConfig } from '@/lib/hooks';
import type { AreaShading } from './area-metrics';
import { useShadingTint } from './choropleth-layer';
import { MapLegend, MapOverlay, RampLegend, type LegendItem } from './map-legend';

/** Blocks are as tall as their value, but for one that would dwarf all others. */
function heightNote({ beyond }: AreaShading): string {
  if (!beyond.length) return 'The taller an area, the more.';
  if (beyond.length > 1) return `The taller an area, the more. ${beyond.length} areas would be far taller still.`;
  const { name, times } = beyond[0]!;
  return `The taller an area, the more. ${name} would be ${formatNumber(times, times < 10 ? 1 : 0)} times as tall.`;
}

/** What the colors, heights and dots on a map of areas mean. Phones fold it behind a button. */
export function AreaLegends({
  title,
  shading,
  facilities = [],
  position = 'bottom-left',
}: {
  title: string;
  shading: AreaShading;
  facilities?: LegendItem[];
  position?: 'bottom-left' | 'bottom-right';
}) {
  const tint = useShadingTint();
  const singleFrom = usePublicConfig().data?.data.capabilities.clusterBelowZoom ?? 11;
  const [open, setOpen] = useState(false);
  // The dots show up where the facilities are no longer counted in groups, nor covered by raised areas. Close to the
  // ground the shading has all but faded.
  const dots = !tint.standing && tint.zoom >= singleFrom ? facilities : [];
  const shaded = tint.cover >= 0.15;
  if (!shaded && !dots.length) return null;
  return (
    <MapOverlay position={position} className={position === 'bottom-right' ? 'items-end' : 'items-start'}>
      <div id="map-legends" className={clsx('flex flex-col gap-2', !open && 'max-sm:hidden')}>
        {dots.length ? <MapLegend items={dots} className="w-56" /> : null}
        {shaded ? <RampLegend title={title} classes={shading.classes} format={(n) => formatNumber(n, shading.digits)} tint={tint} note={tint.standing ? heightNote(shading) : undefined} /> : null}
      </div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="map-legends"
        className="pointer-events-auto min-h-10 rounded-full bg-surface/95 px-4 text-sm font-semibold text-stone-700 shadow-soft ring-1 ring-stone-200 hover:text-ink sm:hidden"
      >
        {open ? 'Hide legend' : 'Legend'}
      </button>
    </MapOverlay>
  );
}

/** The legend of shaded areas under a map (MapView's footer), in the colors they have on it at the moment. */
export function ShadingLegend(props: Omit<Parameters<typeof MapLegend>[0], 'tint' | 'variant'>) {
  return <MapLegend {...props} variant="inline" tint={useShadingTint()} />;
}
