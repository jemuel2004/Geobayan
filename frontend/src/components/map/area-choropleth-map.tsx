'use client';

import type { BoundaryProps, FeatureCollection } from '@/lib/types';
import { AreaLegends } from './area-legends';
import { AREA_METRICS, useAreaShading, type AreaMetric } from './area-metrics';
import { ChoroplethLayer } from './choropleth-layer';
import { MapView } from './map-view';

/** Areas shaded, and in 3D raised, by one measure (quantile classes of one hue). */
export default function AreaChoroplethMap({
  boundaries,
  metric,
  selected,
  onSelect,
  className = 'h-[480px] w-full',
}: {
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  metric: AreaMetric;
  selected?: string | null;
  onSelect?: (code: string) => void;
  className?: string;
}) {
  const { label } = AREA_METRICS[metric];
  const shading = useAreaShading(boundaries, metric);
  return (
    <MapView threeD className={className}>
      <ChoroplethLayer
        id="choropleth"
        data={boundaries}
        fillFor={shading.fillFor}
        heightFor={shading.value}
        labelFor={shading.labelFor}
        selectedCode={selected}
        onSelect={onSelect ? (p) => onSelect(p.psgc_code) : undefined}
        tooltip={(p) => `${p.name} · ${label}: ${shading.format(shading.value(p))}`}
      />
      <AreaLegends title={label} shading={shading} />
    </MapView>
  );
}
