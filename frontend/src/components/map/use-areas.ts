'use client';

import { useMemo, useRef } from 'react';
import { qs, useApi, type ApiError } from '@/lib/api';
import type { AreaStatRow, BoundaryProps, FeatureCollection, Level } from '@/lib/types';

type Areas = FeatureCollection<BoundaryProps>;

/**
 * The areas of one level inside a parent, for a map. With categories given, their `facilities` count only those: the
 * shapes are loaded once and the numbers come from the statistics of the same areas, so another choice of services
 * shows at once and the map never mixes the numbers of two choices. While areas of another place load, the ones before
 * stay.
 */
export function useAreas(scope: 'public' | 'admin', where: { level: Level; parent?: string } | null, categories: string[] | undefined): { areas: Areas | undefined; error: ApiError | undefined } {
  const query = where ? qs({ level: where.level, parent: where.parent }) : null;
  const [shapesAt, countsAt] = scope === 'public' ? ['/public/boundaries/geojson', '/public/statistics'] : ['/boundaries/geojson', '/analytics/distribution'];
  const { data: shapes, error: noShapes } = useApi<Areas>(query === null ? null : shapesAt + query);
  const { data: counts, error: noCounts } = useApi<{ data: AreaStatRow[] }>(query === null ? null : countsAt + query);
  const areas = useMemo(() => {
    if (!shapes || !categories?.length) return shapes;
    const byArea = new Map(counts?.data.map((row) => [row.psgcCode, row.byCategory]));
    if (!shapes.features.every((f) => byArea.has(f.properties.psgc_code))) return undefined;
    return {
      ...shapes,
      features: shapes.features.map((f) => {
        const n = byArea.get(f.properties.psgc_code)!;
        return { ...f, properties: { ...f.properties, facilities: categories.reduce((sum, c) => sum + (n[c] ?? 0), 0) } };
      }),
    };
  }, [shapes, counts, categories]);
  const latest = useRef(areas);
  if (areas) latest.current = areas;
  return { areas: latest.current, error: noShapes ?? (categories?.length ? noCounts : undefined) };
}
