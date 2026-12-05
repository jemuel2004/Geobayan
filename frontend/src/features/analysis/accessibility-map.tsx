'use client';

import { useCallback, useMemo } from 'react';
import { ChoroplethLayer } from '@/components/map/choropleth-layer';
import { FacilityLayer } from '@/components/map/facility-layer';
import { LegendBar, MapLegend } from '@/components/map/map-legend';
import { MapView } from '@/components/map/map-view';
import { OverlayLayer } from '@/components/map/overlay-layer';
import { formatDistance } from '@/lib/format';
import { SERIES } from '@/lib/palette';
import type { BarangayAccessRow, BoundaryProps, FeatureCollection } from '@/lib/types';
import { BANDS, bandOf, NONE_BAND } from './bands';

export interface AccessibilityMapProps {
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  rows: BarangayAccessRow[];
  categoryCode: string;
  categoryName: string;
  groupCode: string;
  radiusM: number;
  serviceAreas: FeatureCollection | undefined;
  showServiceAreas: boolean;
  selected: string | null;
  onSelect: (code: string) => void;
  vectorTiles: boolean;
  clusterBelowZoom: number;
  dataVersion: number;
}

export default function AccessibilityMap(props: AccessibilityMapProps) {
  const byCode = useMemo(() => new Map(props.rows.map((r) => [r.psgcCode, r])), [props.rows]);
  const fillFor = useCallback((p: BoundaryProps) => {
    const r = byCode.get(p.psgc_code);
    return r ? bandOf(r.distanceM).color : null;
  }, [byCode]);
  // 3D: the farther the nearest facility, the taller the barangay.
  const heightFor = useCallback((p: BoundaryProps) => byCode.get(p.psgc_code)?.distanceM ?? null, [byCode]);
  const categories = useMemo(() => [props.categoryCode], [props.categoryCode]);
  const highlight = useMemo(() => [props.groupCode], [props.groupCode]);

  const bandLegend = [
    ...BANDS.map((b) => ({ label: b.label, color: b.color, shape: 'square' as const })),
    { label: NONE_BAND.label, color: NONE_BAND.color, shape: 'square' as const },
  ];
  const pointLegend = [
    { label: props.categoryName, color: SERIES[0] },
    ...(props.showServiceAreas
      ? [{ label: `Within ${formatDistance(props.radiusM)} of a facility`, color: SERIES[0], shape: 'ring' as const }]
      : []),
  ];

  return (
    <>
      <MapView authenticated threeD className="h-[480px] w-full">
        <ChoroplethLayer
          id="access-areas"
          data={props.boundaries}
          fillFor={fillFor}
          heightFor={heightFor}
          fillOpacity={0.7}
          selectedCode={props.selected}
          onSelect={(p) => props.onSelect(p.psgc_code)}
          tooltip={(p) => {
            const r = byCode.get(p.psgc_code);
            if (!r) return p.name;
            return r.distanceM === null
              ? `${p.name}: no ${props.categoryName.toLowerCase()} found`
              : `${p.name}: nearest ${formatDistance(r.distanceM)} (${r.nearestName ?? 'unnamed'})`;
          }}
        />
        <OverlayLayer id="service-areas" data={props.serviceAreas} color={SERIES[0]} visible={props.showServiceAreas} />
        <FacilityLayer
          scope="admin"
          categories={categories}
          highlightGroups={highlight}
          showOthers={false}
          cluster={false}
          vectorTiles={props.vectorTiles}
          clusterBelowZoom={props.clusterBelowZoom}
          dataVersion={props.dataVersion}
        />
      </MapView>
      <LegendBar>
        <MapLegend
          variant="inline"
          title="Distance to nearest facility"
          items={bandLegend}
          note="Measured from a representative point of each barangay (straight line)."
        />
        <MapLegend variant="inline" title="On the map" items={pointLegend} />
      </LegendBar>
    </>
  );
}
