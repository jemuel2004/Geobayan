'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { api, qs } from '@/lib/api';
import { absoluteApiUrl, DIRECT_API_URL } from '@/lib/config';
import { formatNumber } from '@/lib/format';
import { CLUSTER, INK, OTHER, SERIES } from '@/lib/palette';
import type { FeatureCollection } from '@/lib/types';
import { LABEL_FONT, safeRemove, useMap, type CircleColor, type CircleRadius } from './map-view';

const SOURCE = 'gb-facilities';
const L_CLUSTERS = 'facility-clusters';
const L_COUNTS = 'facility-cluster-counts';
const L_OTHERS = 'facility-others';
const L_POINTS = 'facility-points';
const LAYERS = [L_POINTS, L_OTHERS, L_COUNTS, L_CLUSTERS] as const;

/** 1234 -> "1.2k", 12345 -> "12k" (cluster labels stay inside their circle). */
function abbreviated(count: unknown[]): unknown[] {
  return [
    'case',
    ['>=', count, 10000],
    ['concat', ['to-string', ['round', ['/', count, 1000]]], 'k'],
    ['>=', count, 1000],
    ['concat', ['to-string', ['/', ['round', ['/', count, 100]], 10]], 'k'],
    ['to-string', count],
  ];
}

export interface FacilityLayerProps {
  scope: 'public' | 'admin';
  /** Restrict to these categories (undefined = all). */
  categories?: string[];
  /** Up to three facility groups drawn in categorical colors; index = color slot (null = free slot). */
  highlightGroups: (string | null)[];
  /** Draw facilities outside the highlighted groups in neutral gray. */
  showOthers: boolean;
  vectorTiles: boolean;
  clusterBelowZoom: number;
  /** Aggregate points at low zoom (default). Turn off for small single-category layers. */
  cluster?: boolean;
  dataVersion?: number;
  /** A facility was clicked (with its position, for a highlight). */
  onSelect?: (id: number, point: { lon: number; lat: number }) => void;
  onTruncated?: (truncated: boolean) => void;
}

/** Slot i of the highlight array always maps to SERIES[i], so colors follow the group. */
function colorExpression(groups: (string | null)[]): CircleColor {
  const expr: unknown[] = ['match', ['get', 'group']];
  groups.slice(0, 3).forEach((g, i) => {
    if (g) expr.push(g, SERIES[i]);
  });
  if (expr.length === 2) return OTHER;
  expr.push(OTHER);
  return expr as unknown as CircleColor;
}

function groupFilter(groups: (string | null)[], inside: boolean, clustered: boolean): maplibregl.FilterSpecification {
  const active = groups.slice(0, 3).filter((g): g is string => Boolean(g));
  const membership = ['in', ['get', 'group'], ['literal', active]];
  const parts: unknown[] = [inside ? membership : ['!', membership]];
  if (clustered) parts.push(['!', ['has', 'point_count']]);
  return ['all', ...parts] as unknown as maplibregl.FilterSpecification;
}

/** Facility points: vector tiles (server-side clusters) or GeoJSON with client clustering. */
export function FacilityLayer(props: FacilityLayerProps) {
  const map = useMap();
  const latest = useRef(props);
  latest.current = props;
  const { scope, categories, vectorTiles, clusterBelowZoom, dataVersion, highlightGroups, showOthers } = props;
  // Unclustered points are only allowed with a category filter (keeps tiles small).
  const cluster = props.cluster !== false || !categories?.length;
  const categoriesKey = (categories ?? []).join(',');
  const highlightKey = highlightGroups.map((g) => g ?? '').join(',');
  const prefix = scope === 'public' ? '/public' : '';
  // A full address: the map's worker loads the tiles. Public tiles come straight from the API (no sign-in, one hop
  // fewer); the portal's through the website's own address, so the worker sends the sign-in cookie.
  const tileBase = scope === 'public' ? DIRECT_API_URL : absoluteApiUrl();
  const tileUrl = `${tileBase}${prefix}/tiles/facilities/{z}/{x}/{y}.pbf${qs({
    categories: categoriesKey ? categoriesKey.split(',') : undefined,
    points: cluster ? undefined : 1,
    v: dataVersion,
  })}`;
  const tileUrlRef = useRef(tileUrl);
  tileUrlRef.current = tileUrl;

  // Source + layers. A new filter or data version does not rebuild them (see below), so nothing blinks.
  useEffect(() => {
    const { highlightGroups: groups, showOthers: others } = latest.current;
    if (vectorTiles) {
      map.addSource(SOURCE, { type: 'vector', tiles: [tileUrlRef.current], minzoom: 0, maxzoom: 16 });
    } else {
      map.addSource(SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster,
        clusterMaxZoom: clusterBelowZoom - 1,
        clusterRadius: 48,
      });
    }
    const vt = vectorTiles ? { 'source-layer': 'facilities' } : {};
    const pointMinZoom = vectorTiles && cluster ? { minzoom: clusterBelowZoom } : {};
    const clustered = !vectorTiles && cluster;
    const countExpr = vectorTiles ? ['get', 'count'] : ['get', 'point_count'];

    // Always present (empty when not clustering) so delegated event handlers
    // never reference a missing layer. Sized to fit their grid cell (32 px on screen), so neighbours do not pile
    // up into blobs, with the count written inside.
    const clusterSource = vectorTiles ? { 'source-layer': 'clusters', maxzoom: clusterBelowZoom } : { filter: ['has', 'point_count'] as maplibregl.FilterSpecification };
    map.addLayer({
      id: L_CLUSTERS,
      type: 'circle',
      source: SOURCE,
      ...clusterSource,
      paint: {
        'circle-color': CLUSTER,
        'circle-opacity': 0.9,
        'circle-radius': ['interpolate', ['linear'], ['sqrt', countExpr], 1, 8, 10, 11, 32, 13.5, 100, 15.5] as unknown as CircleRadius,
        'circle-stroke-color': INK.surface,
        'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: L_COUNTS,
      type: 'symbol',
      source: SOURCE,
      ...clusterSource,
      layout: {
        'text-field': abbreviated(countExpr) as unknown as maplibregl.ExpressionSpecification,
        'text-font': LABEL_FONT,
        'text-size': ['interpolate', ['linear'], ['sqrt', countExpr], 1, 10, 100, 11.5] as unknown as maplibregl.ExpressionSpecification,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': '#ffffff' },
    });
    map.addLayer({
      id: L_OTHERS,
      type: 'circle',
      source: SOURCE,
      ...vt,
      ...pointMinZoom,
      filter: groupFilter(groups, false, clustered),
      layout: { visibility: others ? 'visible' : 'none' },
      paint: {
        'circle-color': OTHER,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 15, 5.5] as unknown as CircleRadius,
        'circle-stroke-color': INK.surface,
        'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: L_POINTS,
      type: 'circle',
      source: SOURCE,
      ...vt,
      ...pointMinZoom,
      filter: groupFilter(groups, true, clustered),
      paint: {
        'circle-color': colorExpression(groups),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4.5, 15, 7] as unknown as CircleRadius,
        'circle-stroke-color': INK.surface,
        'circle-stroke-width': 2,
      },
    });
    return () => safeRemove(map, LAYERS, SOURCE);
  }, [map, vectorTiles, clusterBelowZoom, prefix, cluster]);

  // Another filter or data version: the tiles in view reload in place, the old ones staying until the new arrive.
  // Set after the next frame: a restyle (as when the colors change with the filter) pauses the source until then,
  // and MapLibre drops a reload asked for while it is paused.
  useEffect(() => {
    if (!vectorTiles) return;
    const current = () => map.getSource(SOURCE) as maplibregl.VectorTileSource | undefined;
    if (current()?.tiles?.[0] === tileUrl) return;
    const apply = () => {
      const source = current();
      if (source && source.tiles?.[0] !== tileUrl) source.setTiles([tileUrl]);
    };
    map.once('render', apply);
    map.triggerRepaint();
    return () => {
      map.off('render', apply);
    };
  }, [map, vectorTiles, tileUrl]);

  // Restyle when the highlighted groups change (no reload).
  useEffect(() => {
    if (!map.getLayer(L_POINTS)) return;
    const groups = highlightKey.split(',').map((g) => g || null);
    const clustered = !vectorTiles && cluster;
    map.setFilter(L_POINTS, groupFilter(groups, true, clustered));
    map.setPaintProperty(L_POINTS, 'circle-color', colorExpression(groups));
    map.setFilter(L_OTHERS, groupFilter(groups, false, clustered));
  }, [map, highlightKey, vectorTiles, categoriesKey, dataVersion, cluster]);

  useEffect(() => {
    if (map.getLayer(L_OTHERS)) map.setLayoutProperty(L_OTHERS, 'visibility', showOthers ? 'visible' : 'none');
  }, [map, showOthers, vectorTiles, categoriesKey, dataVersion, cluster]);

  // GeoJSON fallback: load the facilities in view (debounced on map move).
  useEffect(() => {
    if (vectorTiles) return;
    const cats = categoriesKey ? categoriesKey.split(',') : undefined;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const b = map.getBounds();
      const clampLon = (v: number) => Math.max(-180, Math.min(180, v));
      const clampLat = (v: number) => Math.max(-85, Math.min(85, v));
      const bbox = [clampLon(b.getWest()), clampLat(b.getSouth()), clampLon(b.getEast()), clampLat(b.getNorth())]
        .map((n) => n.toFixed(5))
        .join(',');
      try {
        const fc = await api<FeatureCollection>(`${prefix}/facilities/geojson${qs({ bbox, categories: cats, limit: 10000 })}`, {
          signal: controller.signal,
        });
        const source = map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
        source?.setData(fc as unknown as GeoJSON.FeatureCollection);
        latest.current.onTruncated?.(Boolean(fc.truncated));
      } catch (err) {
        if ((err as Error).name !== 'AbortError') console.warn('[map] facilities failed to load', err);
      }
    };
    const onMoveEnd = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 250);
    };
    map.on('moveend', onMoveEnd);
    void load();
    return () => {
      clearTimeout(timer);
      controller?.abort();
      map.off('moveend', onMoveEnd);
    };
  }, [map, vectorTiles, categoriesKey, dataVersion, prefix, cluster]);

  // Hover labels, selection and cluster zoom.
  useEffect(() => {
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '260px' });
    const onEnter = (e: maplibregl.MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const p = (e.features?.[0]?.properties ?? {}) as Record<string, unknown>;
      const count = p.count ?? p.point_count;
      popup
        .setLngLat(e.lngLat)
        .setText(count ? `${formatNumber(Number(count))} facilities · click to zoom in` : String(p.name ?? 'Unnamed facility'))
        .addTo(map);
    };
    const onMove = (e: maplibregl.MapLayerMouseEvent) => popup.setLngLat(e.lngLat);
    const onLeave = () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    };
    const onPointClick = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      const id = Number(f?.id ?? (f?.properties as Record<string, unknown> | undefined)?.id);
      if (!id) return;
      const c = f?.geometry.type === 'Point' ? (f.geometry.coordinates as [number, number]) : null;
      latest.current.onSelect?.(id, c ? { lon: c[0], lat: c[1] } : { lon: e.lngLat.lng, lat: e.lngLat.lat });
    };
    const onClusterClick = (e: maplibregl.MapLayerMouseEvent) => {
      map.easeTo({ center: e.lngLat, zoom: Math.min(map.getZoom() + 2, latest.current.clusterBelowZoom + 0.5), duration: 700 });
    };
    const pointLayers = [L_POINTS, L_OTHERS];
    for (const l of [...pointLayers, L_CLUSTERS]) {
      map.on('mouseenter', l, onEnter);
      map.on('mousemove', l, onMove);
      map.on('mouseleave', l, onLeave);
    }
    for (const l of pointLayers) map.on('click', l, onPointClick);
    map.on('click', L_CLUSTERS, onClusterClick);
    return () => {
      for (const l of [...pointLayers, L_CLUSTERS]) {
        map.off('mouseenter', l, onEnter);
        map.off('mousemove', l, onMove);
        map.off('mouseleave', l, onLeave);
      }
      for (const l of pointLayers) map.off('click', l, onPointClick);
      map.off('click', L_CLUSTERS, onClusterClick);
      popup.remove();
    };
  }, [map]);

  return null;
}
