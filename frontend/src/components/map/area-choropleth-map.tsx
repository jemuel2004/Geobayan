'use client';

import { useCallback, useMemo } from 'react';
import { classify, colorFor, legendFor } from '@/lib/classify';
import { formatNumber } from '@/lib/format';
import type { BoundaryProps, FeatureCollection } from '@/lib/types';
import { AREA_METRICS, type AreaMetric } from './area-facility-map';
import { ChoroplethLayer } from './choropleth-layer';
import { LegendBar, MapLegend } from './map-legend';
import { MapView } from './map-view';

/** Areas shaded by one metric (sequential blue, quantile classes). */
export default function AreaChoroplethMap({
  boundaries,
  metric,
  selected,
  onSelect,
  className = 'h-[420px] w-full',
}: {
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  metric: AreaMetric;
  selected?: string | null;
  onSelect?: (code: string) => void;
  className?: string;
}) {
  const m = AREA_METRICS[metric];
  const classes = useMemo(
    () => classify((boundaries?.features ?? []).map((f) => m.value(f.properties)).filter((v): v is number => v !== null)),
    [boundaries, m],
  );
  const fillFor = useCallback((p: BoundaryProps) => colorFor(m.value(p), classes), [m, classes]);
  const legend = useMemo(() => legendFor(classes, (n) => formatNumber(n, m.digits)), [classes, m]);

  return (
    <>
      <MapView authenticated threeD className={className}>
        <ChoroplethLayer
          id="choropleth"
          data={boundaries}
          fillFor={fillFor}
          heightFor={m.value}
          selectedCode={selected}
          onSelect={onSelect ? (p) => onSelect(p.psgc_code) : undefined}
          tooltip={(p) => {
            const v = m.value(p);
            return `${p.name} · ${m.label}: ${v === null ? 'no data' : formatNumber(v, m.digits)}`;
          }}
        />
      </MapView>
      <LegendBar>
        <MapLegend variant="inline" title={m.label} items={legend} note="Quantile classes of the areas shown." />
      </LegendBar>
    </>
  );
}
