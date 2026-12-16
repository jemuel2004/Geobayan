'use client';

import { useCallback, useMemo } from 'react';
import { ShadingLegend } from '@/components/map/area-legends';
import { ChoroplethLayer } from '@/components/map/choropleth-layer';
import { LegendBar } from '@/components/map/map-legend';
import { MapView } from '@/components/map/map-view';
import { NEED_META } from '@/components/ui/badge';
import { formatNumber } from '@/lib/format';
import { NO_DATA } from '@/lib/palette';
import type { BarangayGap, BoundaryProps, FeatureCollection } from '@/lib/types';

export default function GapsMap({
  boundaries,
  rows,
  selected,
  onSelect,
}: {
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  rows: BarangayGap[];
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  const byCode = useMemo(() => new Map(rows.map((r) => [r.psgcCode, r])), [rows]);
  const fillFor = useCallback((p: BoundaryProps) => {
    const r = byCode.get(p.psgc_code);
    return r ? NEED_META[r.needClass].color : null;
  }, [byCode]);
  // 3D: the higher the Underserved Index, the taller the barangay.
  const heightFor = useCallback((p: BoundaryProps) => byCode.get(p.psgc_code)?.index ?? null, [byCode]);
  return (
    <MapView
      threeD
      className="h-[480px] w-full"
      footer={
        <LegendBar>
          <ShadingLegend
            title="Underserved Index"
            items={[
              { label: NEED_META.high.label, color: NEED_META.high.color, shape: 'square' },
              { label: NEED_META.moderate.label, color: NEED_META.moderate.color, shape: 'square' },
              { label: NEED_META.low.label, color: NEED_META.low.color, shape: 'square' },
              { label: 'Not analyzed', color: NO_DATA, shape: 'square' },
            ]}
          />
        </LegendBar>
      }
    >
      <ChoroplethLayer
        id="gap-areas"
        data={boundaries}
        fillFor={fillFor}
        heightFor={heightFor}
        selectedCode={selected}
        onSelect={(p) => onSelect(p.psgc_code)}
        tooltip={(p) => {
          const r = byCode.get(p.psgc_code);
          return r ? `#${r.rank} ${p.name}: ${NEED_META[r.needClass].label} (index ${formatNumber(r.index, 2)})` : p.name;
        }}
      />
    </MapView>
  );
}
