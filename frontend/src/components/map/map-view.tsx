'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import clsx from 'clsx';
import * as maplibregl from 'maplibre-gl';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '@/lib/api';
import { basemapById, isBasemapId, storeBasemap, storedBasemap, type Basemap, type BasemapId } from '@/lib/basemaps';
import { API_ORIGIN, MAP_STYLE_URL, PH_VIEW, RASTER_ATTRIBUTION, RASTER_TILES_URL } from '@/lib/config';
import { settingValue, usePublicConfig } from '@/lib/hooks';
import { BasemapSwitcher } from './basemap-switcher';

/*
 * MapLibre GL 6 renders tiles in a web worker loaded from a separate file,
 * which scripts/copy-maplibre-worker.mjs places in /public.
 */
let workerConfigured = false;
export function configureWorker() {
  if (workerConfigured) return;
  maplibregl.setWorkerUrl(new URL('/maplibre-gl-worker.mjs', window.location.origin).href);
  workerConfigured = true;
}

const MapContext = createContext<maplibregl.Map | null>(null);

/** The map instance (inside <MapView> children, available once the style has loaded). */
export function useMap(): maplibregl.Map {
  const map = useContext(MapContext);
  if (!map) throw new Error('useMap must be used inside <MapView>');
  return map;
}

const BasemapContext = createContext<Basemap>(basemapById('streets'));

/** The basemap currently shown (layers adapt, e.g. lighter shading over photos). */
export function useBasemap(): Basemap {
  return useContext(BasemapContext);
}

const ALT = 'gb-basemap';

interface BaseLayer {
  id: string;
  visibility: 'visible' | 'none';
}

/**
 * Switches the basemap without touching data layers: the deployment's own
 * style layers are hidden and a raster basemap (plus overlays) is inserted
 * underneath everything else.
 */
function applyBasemap(map: maplibregl.Map, basemap: Basemap, base: BaseLayer[]) {
  const style = map.getStyle();
  for (const layer of style.layers) if (layer.id.startsWith(ALT)) map.removeLayer(layer.id);
  for (const id of Object.keys(style.sources)) if (id.startsWith(ALT)) map.removeSource(id);

  const custom = Boolean(basemap.raster);
  for (const layer of base) {
    if (map.getLayer(layer.id)) map.setLayoutProperty(layer.id, 'visibility', custom ? 'none' : layer.visibility);
  }
  if (!basemap.raster) return;

  // Ids are unique per basemap: re-adding a source under the same id can keep the previous tiles.
  const id = `${ALT}-${basemap.id}`;
  map.addSource(`${id}-src`, { type: 'raster', ...basemap.raster });
  map.addLayer({ id, type: 'raster', source: `${id}-src` }, map.getStyle().layers[0]?.id);
  if (basemap.background) {
    map.addLayer({ id: `${id}-bg`, type: 'background', paint: { 'background-color': basemap.background } }, id);
  }

  // Overlays (roads, place names) sit right above the base and below all data layers.
  const baseIds = new Set(base.map((l) => l.id));
  const firstData = map.getStyle().layers.find((l) => !baseIds.has(l.id) && !l.id.startsWith(ALT))?.id;
  basemap.overlays?.forEach((overlay, i) => {
    map.addSource(`${id}-overlay-${i}-src`, { type: 'raster', ...overlay });
    map.addLayer({ id: `${id}-overlay-${i}`, type: 'raster', source: `${id}-overlay-${i}-src` }, firstData);
  });
}

function baseStyle(): maplibregl.StyleSpecification | string {
  if (MAP_STYLE_URL) return MAP_STYLE_URL;
  return {
    version: 8,
    sources: {
      basemap: {
        type: 'raster',
        tiles: [RASTER_TILES_URL],
        tileSize: 256,
        maxzoom: 19,
        attribution: RASTER_ATTRIBUTION,
      },
    },
    layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
  };
}

export type BBox = [number, number, number, number];

export interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  /** Fits the map to these bounds whenever the value changes. */
  fitBounds?: BBox | null;
  /** Attach the signed-in user's token to requests to the GeoBayan API (admin maps). */
  authenticated?: boolean;
  /** Show the Streets / Satellite / Terrain… picker (default true). */
  basemapControl?: boolean;
  /** Force a basemap (e.g. a settings preview) instead of the remembered/default one. */
  basemap?: BasemapId;
  onClick?: (e: maplibregl.MapMouseEvent) => void;
  className?: string;
  children?: ReactNode;
}

export function MapView({
  center,
  zoom,
  fitBounds,
  authenticated,
  basemapControl = true,
  basemap: forcedBasemap,
  onClick,
  className,
  children,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [controlEl, setControlEl] = useState<HTMLElement | null>(null);
  const baseLayers = useRef<BaseLayer[]>([]);
  const initial = useRef({ center, zoom, authenticated, basemapControl });

  // Basemap: this browser's last choice, else the default set in Settings > Map.
  const { data: cfg } = usePublicConfig();
  const configured = settingValue<string>(cfg?.data, 'map.default_basemap', 'streets');
  const [chosen, setChosen] = useState<BasemapId | null>(null);
  useEffect(() => setChosen(storedBasemap()), []);
  const basemapId: BasemapId = forcedBasemap ?? chosen ?? (isBasemapId(configured) ? configured : 'streets');
  const basemap = basemapById(basemapId);

  useEffect(() => {
    if (!containerRef.current) return;
    configureWorker();
    const { center: c, zoom: z, authenticated: auth, basemapControl: withPicker } = initial.current;
    const m = new maplibregl.Map({
      container: containerRef.current,
      style: baseStyle(),
      center: c ?? PH_VIEW.center,
      zoom: z ?? PH_VIEW.zoom,
      attributionControl: { compact: true },
      transformRequest: (url) => {
        if (auth && url.startsWith(API_ORIGIN)) {
          const token = getToken();
          if (token) return { url, headers: { Authorization: `Bearer ${token}` } };
        }
        return { url };
      },
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
    m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    if (withPicker) {
      const el = document.createElement('div');
      el.className = 'maplibregl-ctrl';
      m.addControl({ onAdd: () => el, onRemove: () => el.remove() }, 'top-right');
      setControlEl(el);
    }
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    m.on('load', () => {
      // Layers of the deployment's own style (restored when "Streets" is picked again).
      baseLayers.current = m.getStyle().layers.map((l) => ({
        id: l.id,
        visibility: m.getLayoutProperty(l.id, 'visibility') === 'none' ? 'none' : 'visible',
      }));
      setMap(m);
    });
    return () => {
      setMap(null);
      setControlEl(null);
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (map) applyBasemap(map, basemap, baseLayers.current);
  }, [map, basemap]);

  const boundsKey = fitBounds ? fitBounds.join(',') : '';
  useEffect(() => {
    if (!map || !fitBounds) return;
    map.fitBounds(fitBounds, { padding: 48, duration: 700, maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, boundsKey]);

  useEffect(() => {
    if (!map || !onClick) return;
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map, onClick]);

  return (
    <div className={clsx('relative overflow-hidden', className)}>
      {/* Inline style on purpose: maplibre-gl.css sets `.maplibregl-map { position: relative }`
          on this element, which would override a utility class and collapse its height. */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      <MapContext.Provider value={map}>
        <BasemapContext.Provider value={basemap}>{map ? children : null}</BasemapContext.Provider>
      </MapContext.Provider>
      {controlEl
        ? createPortal(
            <BasemapSwitcher
              value={basemapId}
              onChange={(id) => {
                setChosen(id);
                storeBasemap(id);
              }}
            />,
            controlEl,
          )
        : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers shared by layer components
// ---------------------------------------------------------------------------

/** Layer ids of the facility layer; area layers are inserted below them. */
export const FACILITY_LAYER_IDS = ['facility-clusters', 'facility-others', 'facility-points'] as const;

export function firstFacilityLayer(map: maplibregl.Map): string | undefined {
  return FACILITY_LAYER_IDS.find((id) => map.getLayer(id));
}

/** Removes layers and a source, tolerating a map that was already destroyed. */
export function safeRemove(map: maplibregl.Map, layerIds: readonly string[], sourceId?: string) {
  try {
    for (const id of layerIds) if (map.getLayer(id)) map.removeLayer(id);
    if (sourceId && map.getSource(sourceId)) map.removeSource(sourceId);
  } catch {
    /* map removed during unmount */
  }
}

export function bboxOf(fc: { features: { geometry: { coordinates: unknown } | null }[] }): BBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const [x, y] = c as [number, number];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      return;
    }
    for (const child of c) visit(child);
  };
  for (const f of fc.features) visit(f.geometry?.coordinates);
  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

type CircleLayer = Extract<maplibregl.LayerSpecification, { type: 'circle' }>;
type FillLayer = Extract<maplibregl.LayerSpecification, { type: 'fill' }>;
/** Data-driven paint values (MapLibre validates expressions at runtime). */
export type CircleColor = NonNullable<NonNullable<CircleLayer['paint']>['circle-color']>;
export type CircleRadius = NonNullable<NonNullable<CircleLayer['paint']>['circle-radius']>;
export type FillColor = NonNullable<NonNullable<FillLayer['paint']>['fill-color']>;
