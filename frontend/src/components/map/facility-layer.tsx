'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { qs } from '@/lib/api';
import { absoluteApiUrl, DIRECT_API_URL } from '@/lib/config';
import { formatNumber } from '@/lib/format';
import { usePublicConfig } from '@/lib/hooks';
import { LABEL_FONT } from '@/lib/map-style';
import { DOT, INK, OTHER, SERIES } from '@/lib/palette';
import { FACILITY_LAYERS, facilityAt, safeRemove, useMap, useMapLook, type CircleColor, type CircleRadius } from './map-view';
import { useMapColors } from './use-map-colors';

const SOURCE = 'gb-facilities';
const { points: L_POINTS, others: L_OTHERS, groups: L_GROUPS } = FACILITY_LAYERS;
const L_COUNTS = 'facility-cluster-counts';
/** Farther out than this the groups would only hide the shaded areas, whose colors already say how many there are. */
const GROUPS_FROM = 6.5;

type Expression = maplibregl.ExpressionSpecification;
const byZoom = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as Expression;

/** 1234 -> "1.2k", 12345 -> "12k" (the count stays inside its circle). */
const COUNT = ['get', 'count'];
const SHORT_COUNT = [
  'case',
  ['>=', COUNT, 10000],
  ['concat', ['to-string', ['round', ['/', COUNT, 1000]]], 'k'],
  ['>=', COUNT, 1000],
  ['concat', ['to-string', ['/', ['round', ['/', COUNT, 100]], 10]], 'k'],
  ['to-string', COUNT],
] as unknown as Expression;

export interface FacilityLayerProps {
  scope: 'public' | 'admin';
  /** Only these categories (undefined = all). */
  categories?: string[];
  /** Only the facilities of this area (PSGC code of any level; undefined = the whole country). */
  area?: string | null;
  /** Up to three facility groups drawn in categorical colors; index = color slot (null = free slot). */
  highlightGroups: (string | null)[];
  /** The highlighted groups in the map's own neutral color: for a map of one type over shaded areas. */
  plain?: boolean;
  /** Also draw the facilities outside the highlighted groups. */
  showOthers: boolean;
  /** Gather the facilities into counted groups at low zoom (default). Turn off for a single category. */
  cluster?: boolean;
  /** A facility was clicked (with its position, for a highlight). Leave out to let clicks through. */
  onSelect?: (id: number, point: { lon: number; lat: number }) => void;
}

/** Slot i of the highlight array always maps to SERIES[i], so colors follow the group. */
function colorExpression(groups: string[], slots: (string | null)[], color: (c: string) => string): CircleColor {
  if (!groups.length) return color(OTHER);
  return ['match', ['get', 'group'], ...groups.flatMap((g) => [g, color(SERIES[slots.indexOf(g)]!)]), color(OTHER)] as unknown as CircleColor;
}

const inGroups = (groups: string[], inside: boolean) => {
  const member = ['in', ['get', 'group'], ['literal', groups]];
  return (inside ? member : ['!', member]) as unknown as maplibregl.FilterSpecification;
};

/** All facilities as vector tiles of the GeoBayan API: counted groups from afar, every single one from city level on. */
export function FacilityLayer(props: FacilityLayerProps) {
  const map = useMap();
  const color = useMapColors();
  const { raised, raisedUntil, areasUntil } = useMapLook();
  const { data: cfg } = usePublicConfig();
  const latest = useRef(props);
  latest.current = props;
  const { scope, categories, area, highlightGroups, plain, showOthers } = props;
  // Single points from afar are only there with a category filter (keeps tiles small).
  const grouped = props.cluster !== false || !categories?.length;
  const singleFrom = grouped ? cfg?.data.capabilities.clusterBelowZoom ?? 11 : 0;
  const highlightKey = highlightGroups.slice(0, 3).map((g) => g ?? '').join(',');

  // A full address: the map's worker loads the tiles. Public tiles come straight from the API (no sign-in, one hop
  // fewer); the portal's through the website's own address, so the worker sends the sign-in cookie. The data version
  // keeps old tiles in the browser's cache from showing old data.
  const version = cfg?.data.dataVersion;
  const tileUrl =
    version === undefined
      ? null
      : `${scope === 'public' ? `${DIRECT_API_URL}/public` : absoluteApiUrl()}/tiles/facilities/{z}/{x}/{y}.pbf${qs({
          categories: categories?.length ? categories : undefined,
          points: grouped ? undefined : 1,
          area: area ?? undefined,
          v: version,
        })}`;
  const tileUrlRef = useRef(tileUrl);
  tileUrlRef.current = tileUrl;
  const ready = tileUrl !== null;

  // Source + layers; colors and filters come below. Another filter or data version does not rebuild them, so nothing
  // blinks.
  useEffect(() => {
    if (!ready) return;
    map.addSource(SOURCE, { type: 'vector', tiles: [tileUrlRef.current!], minzoom: 0, maxzoom: 16 });
    const groups = { source: SOURCE, 'source-layer': 'clusters', maxzoom: Math.max(singleFrom, 0.1) } as const;
    const single = { source: SOURCE, 'source-layer': 'facilities', minzoom: singleFrom } as const;
    map.addLayer({
      id: L_GROUPS,
      type: 'circle',
      ...groups,
      paint: {
        // The area of a circle stands for its count.
        'circle-radius': ['interpolate', ['linear'], ['sqrt', COUNT], 1, 9, 10, 11.5, 32, 14.5, 100, 19] as unknown as CircleRadius,
        'circle-stroke-width': 1,
      },
    });
    map.addLayer({
      id: L_COUNTS,
      type: 'symbol',
      ...groups,
      layout: {
        'text-field': SHORT_COUNT,
        'text-font': LABEL_FONT,
        'text-size': ['interpolate', ['linear'], ['sqrt', COUNT], 1, 10.5, 100, 12.5] as unknown as Expression,
        // Always there, and the names of the map (a layer below) keep clear of the whole circle.
        'text-allow-overlap': true,
        'text-padding': 6,
      },
    });
    map.addLayer({
      id: L_OTHERS,
      type: 'circle',
      ...single,
      paint: { 'circle-radius': byZoom(9, 1.6, 11, 2.3, 13, 3.6, 15, 5.5, 17, 7) as CircleRadius, 'circle-stroke-width': byZoom(10, 0.5, 13, 0.9, 15, 1.5) },
    });
    map.addLayer({
      id: L_POINTS,
      type: 'circle',
      ...single,
      paint: { 'circle-radius': byZoom(8, 2.6, 11, 3.8, 13, 5, 15, 7, 17, 8.5) as CircleRadius, 'circle-stroke-width': byZoom(10, 0.9, 14, 2) },
    });
    return () => safeRemove(map, [L_POINTS, L_OTHERS, L_COUNTS, L_GROUPS], SOURCE);
  }, [map, ready, singleFrom]);

  // Another filter, area or data version: the tiles in view reload in place, the old ones staying until the new arrive.
  // Set after the next frame: a restyle (as when the colors change with the filter) pauses the source until then,
  // and MapLibre drops a reload asked for while it is paused.
  useEffect(() => {
    if (!tileUrl) return;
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
  }, [map, tileUrl]);

  // Restyle when the highlighted groups or the theme change (no reload).
  useEffect(() => {
    if (!map.getLayer(L_POINTS)) return;
    const slots = highlightKey.split(',').map((g) => g || null);
    const active = slots.filter((g): g is string => Boolean(g));
    map.setFilter(L_POINTS, inGroups(active, true));
    map.setFilter(L_OTHERS, inGroups(active, false));
    map.setPaintProperty(L_POINTS, 'circle-color', plain ? color(DOT) : colorExpression(active, slots, color));
    // Gray beside colored groups; with no group picked these dots are what the map is about.
    map.setPaintProperty(L_OTHERS, 'circle-color', color(active.length ? OTHER : DOT));
    map.setPaintProperty(L_GROUPS, 'circle-color', color(INK.surface));
    map.setPaintProperty(L_GROUPS, 'circle-stroke-color', color(INK.primary));
    map.setPaintProperty(L_COUNTS, 'text-color', color(INK.primary));
    for (const layer of [L_POINTS, L_OTHERS]) map.setPaintProperty(layer, 'circle-stroke-color', color(INK.surface));
  }, [map, ready, singleFrom, highlightKey, plain, color]);

  useEffect(() => {
    if (map.getLayer(L_OTHERS)) map.setLayoutProperty(L_OTHERS, 'visibility', showOthers ? 'visible' : 'none');
  }, [map, ready, singleFrom, showOthers]);

  // Raised areas hide the ground they stand on: the facilities wait until the areas have sunk back into it. Counted
  // groups would also cover flat areas, whose colors and list say the same: they come up closer than that.
  useEffect(() => {
    if (!map.getLayer(L_POINTS)) return;
    const from = raised ? raisedUntil : 0;
    const groupsEnd = Math.max(singleFrom, 0.1);
    const groupsFrom = Math.min(Math.max(from, areasUntil, GROUPS_FROM), groupsEnd);
    for (const layer of [L_GROUPS, L_COUNTS]) map.setLayerZoomRange(layer, groupsFrom, groupsEnd);
    const appear = byZoom(groupsFrom, 0, groupsFrom + 0.4, 1);
    map.setPaintProperty(L_GROUPS, 'circle-opacity', appear);
    map.setPaintProperty(L_GROUPS, 'circle-stroke-opacity', byZoom(groupsFrom, 0, groupsFrom + 0.4, 0.4));
    map.setPaintProperty(L_COUNTS, 'text-opacity', appear);
    for (const layer of [L_POINTS, L_OTHERS]) map.setLayerZoomRange(layer, Math.max(from, singleFrom), 24);
  }, [map, ready, singleFrom, raised, raisedUntil, areasUntil]);

  // Names under the pointer, selection, and groups that open when they are clicked.
  useEffect(() => {
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '260px' });
    let frame = 0;
    let pointed = false;
    const leave = () => {
      cancelAnimationFrame(frame);
      if (pointed) {
        map.getCanvas().style.cursor = '';
        popup.remove();
      }
      pointed = false;
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const found = map.isMoving() || !latest.current.onSelect ? null : facilityAt(map, e.point);
        if (!found) return leave();
        const { count, name } = found.properties as { count?: number; name?: string };
        map.getCanvas().style.cursor = 'pointer';
        pointed = true;
        popup
          .setLngLat(e.lngLat)
          .setText(count ? `${formatNumber(count)} facilities · click to zoom in` : name || 'Unnamed facility')
          .addTo(map);
      });
    };
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const { onSelect } = latest.current;
      const found = onSelect ? facilityAt(map, e.point) : null;
      if (!found || !onSelect) return;
      leave();
      const at = (found.geometry as GeoJSON.Point).coordinates as [number, number];
      if (found.layer.id === L_GROUPS) {
        map.easeTo({ center: at, zoom: Math.min(map.getZoom() + 2, singleFrom + 0.5), duration: 700 });
        return;
      }
      const id = Number(found.id ?? found.properties.id);
      if (id) onSelect(id, { lon: at[0], lat: at[1] });
    };
    map.on('mousemove', onMove);
    map.on('mouseout', leave);
    map.on('click', onClick);
    return () => {
      leave();
      map.off('mousemove', onMove);
      map.off('mouseout', leave);
      map.off('click', onClick);
    };
  }, [map, singleFrom]);

  return null;
}
