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

const ViewContext = createContext(false);

/** True while the map shows the tilted 3D view (area layers rise by their value). */
export function useIs3D(): boolean {
  return useContext(ViewContext);
}

const ALT = 'gb-basemap';

/** Fonts for map labels such as cluster counts (OpenFreeMap: free, no key). */
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const LABEL_FONT = ['Noto Sans Bold'];

/** Elevation for relief shading and 3D terrain: AWS Open Data terrain tiles (Terrarium encoding, no key). */
const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const DEM_ATTRIBUTION = 'Elevation: Terrain Tiles (Mapzen, AWS Open Data)';
const TERRAIN = 'gb-terrain';
const TERRAIN_SRC = `${TERRAIN}-dem`;
const SHADE_SRC = `${TERRAIN}-shade-dem`;
const SHADE = `${TERRAIN}-hillshade`;
const PITCH_3D = 58;
const STORAGE_3D = 'gb.map3d';
/** Camera flights: speed in screenfuls per second along the arc, so short hops are quick and long ones calm. */
export const FLIGHT = { speed: 1.8, curve: 1.42 } as const;

function stored3D(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_3D) === '1';
  } catch {
    return false;
  }
}

function store3D(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_3D, on ? '1' : '0');
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

/** The first layer above the basemap, its overlays and the relief shading. */
function firstDataLayer(map: maplibregl.Map, base: BaseLayer[]): string | undefined {
  const baseIds = new Set(base.map((l) => l.id));
  return map.getStyle().layers.find((l) => !baseIds.has(l.id) && !l.id.startsWith(ALT) && !l.id.startsWith(TERRAIN))?.id;
}

function demSource(): maplibregl.RasterDEMSourceSpecification {
  return { type: 'raster-dem', tiles: [DEM_TILES], tileSize: 256, maxzoom: 14, encoding: 'terrarium', attribution: DEM_ATTRIBUTION };
}

/** Sky, horizon haze and the glow around the globe when zoomed out; darker over the night basemap. */
function skyFor(basemap: Basemap): maplibregl.SkySpecification {
  const dark = basemap.id === 'dark';
  return {
    'sky-color': dark ? '#0d1820' : '#8fc3e4',
    'horizon-color': dark ? '#24323c' : '#e4f0f5',
    'fog-color': dark ? '#1c252c' : '#edf3f5',
    'sky-horizon-blend': 0.55,
    'horizon-fog-blend': 0.7,
    'fog-ground-blend': 0.85,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.7, 7, 0],
  };
}

/**
 * 3D on: terrain from the elevation tiles, plus relief shading over drawn basemaps (photos already show relief).
 * 3D off: both removed. The camera tilt is handled by the caller.
 */
function applyTerrain(map: maplibregl.Map, on: boolean, basemap: Basemap, base: BaseLayer[]) {
  if (!on) {
    if (map.getTerrain()) map.setTerrain(null);
    if (map.getLayer(SHADE)) map.removeLayer(SHADE);
    return;
  }
  if (!map.getSource(TERRAIN_SRC)) map.addSource(TERRAIN_SRC, demSource());
  if (basemap.imagery) {
    if (map.getLayer(SHADE)) map.removeLayer(SHADE);
  } else if (!map.getLayer(SHADE)) {
    // A source of its own, as MapLibre advises when terrain and hillshade share elevation tiles.
    if (!map.getSource(SHADE_SRC)) map.addSource(SHADE_SRC, demSource());
    map.addLayer(
      {
        id: SHADE,
        type: 'hillshade',
        source: SHADE_SRC,
        paint: {
          'hillshade-exaggeration': basemap.id === 'dark' ? 0.25 : 0.32,
          'hillshade-shadow-color': '#16323b',
          'hillshade-highlight-color': '#ffffff',
          'hillshade-accent-color': '#16323b',
        },
      },
      firstDataLayer(map, base),
    );
  }
  map.setTerrain({ source: TERRAIN_SRC, exaggeration: 1.5 });
}

/** The 2D / 3D switch in the map's control stack (pressed = 3D). */
function ViewToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    // Colors on the wrapper: MapLibre's control CSS re-colors buttons on hover.
    <div className={clsx('rounded-[4px] shadow-[0_0_0_2px_rgba(0,0,0,0.1)]', on ? 'bg-brand-600' : 'bg-white')}>
      <button
        type="button"
        onClick={() => onChange(!on)}
        aria-pressed={on}
        aria-label="3D view"
        title={on ? 'Back to the flat map' : '3D view: tilt the map, show the terrain and raise each area by its value'}
        className={clsx(
          'flex size-[29px] items-center justify-center rounded-[4px] font-sans text-[12px] font-bold tracking-tight pointer-coarse:size-10 pointer-coarse:text-[13px]',
          on ? 'text-white' : 'text-[#333]',
        )}
      >
        3D
      </button>
    </div>
  );
}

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
  const firstData = firstDataLayer(map, base);
  basemap.overlays?.forEach((overlay, i) => {
    map.addSource(`${id}-overlay-${i}-src`, { type: 'raster', ...overlay });
    map.addLayer({ id: `${id}-overlay-${i}`, type: 'raster', source: `${id}-overlay-${i}-src` }, firstData);
  });
}

function baseStyle(): maplibregl.StyleSpecification | string {
  if (MAP_STYLE_URL) return MAP_STYLE_URL;
  return {
    version: 8,
    glyphs: GLYPHS,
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
  /** Where the camera returns when fitBounds goes back to null (e.g. the whole country). */
  home?: { center: [number, number]; zoom: number };
  /** The 3D switch (tilt, terrain relief, raised areas), the globe when zoomed out and the sky. */
  threeD?: boolean;
  /** The locate-me button (the browser asks for permission first). */
  locate?: boolean;
  onLocate?: (p: { lon: number; lat: number }) => void;
  /** Space covered by panels drawn over the map: centering and zooming keep clear of it. */
  padding?: Partial<maplibregl.PaddingOptions>;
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
  home,
  threeD = false,
  locate = false,
  onLocate,
  padding,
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
  const [toggleEl, setToggleEl] = useState<HTMLElement | null>(null);
  const baseLayers = useRef<BaseLayer[]>([]);
  const initial = useRef({ center, zoom, authenticated, basemapControl, threeD, locate });
  const locateCb = useRef(onLocate);
  locateCb.current = onLocate;
  const paddingRef = useRef(padding);
  paddingRef.current = padding;

  // 3D: this browser's last choice (read after mounting, so server and client render the same).
  const [is3D, setIs3D] = useState(false);
  const toggleSource = useRef<'button' | 'gesture'>('button');
  useEffect(() => {
    if (threeD) setIs3D(stored3D());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const { center: c, zoom: z, authenticated: auth, basemapControl: withPicker, threeD: with3D, locate: withLocate } = initial.current;
    const m = new maplibregl.Map({
      container: containerRef.current,
      style: baseStyle(),
      center: c ?? PH_VIEW.center,
      zoom: z ?? PH_VIEW.zoom,
      maxPitch: 70,
      attributionControl: { compact: true },
      transformRequest: (url) => {
        if (auth && url.startsWith(API_ORIGIN)) {
          const token = getToken();
          if (token) return { url, headers: { Authorization: `Bearer ${token}` } };
        }
        return { url };
      },
    });
    const addElementControl = (set: (el: HTMLElement) => void) => {
      const el = document.createElement('div');
      el.className = 'maplibregl-ctrl';
      m.addControl({ onAdd: () => el, onRemove: () => el.remove() }, 'top-right');
      set(el);
    };
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: with3D }), 'top-right');
    if (with3D) addElementControl(setToggleEl);
    if (withLocate) {
      const geolocate = new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true, timeout: 10_000 },
        fitBoundsOptions: { maxZoom: 15 },
      });
      geolocate.on('geolocate', (e) => locateCb.current?.({ lon: e.coords.longitude, lat: e.coords.latitude }));
      m.addControl(geolocate, 'top-right');
    }
    if (withPicker) addElementControl(setControlEl);
    m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    m.on('load', () => {
      // Layers of the deployment's own style (restored when "Streets" is picked again).
      baseLayers.current = m.getStyle().layers.map((l) => ({
        id: l.id,
        visibility: m.getLayoutProperty(l.id, 'visibility') === 'none' ? 'none' : 'visible',
      }));
      // Zoomed out, the country sits on a globe; from city level down the map is flat as usual.
      if (with3D) m.setProjection({ type: 'globe' });
      // Padding before any layer moves the camera: setting it later interrupts a flight in progress.
      const p = paddingRef.current;
      if (p) m.setPadding({ top: p.top ?? 0, right: p.right ?? 0, bottom: p.bottom ?? 0, left: p.left ?? 0 });
      setMap(m);
    });
    // Narrow screens: the credits fold behind their (i) button once the map is ready, as MapLibre does on the first drag.
    m.once('idle', () => {
      if (m.getCanvasContainer().offsetWidth > 640) return;
      m.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')?.classList.remove('maplibregl-compact-show');
    });
    // Tilting by hand (two fingers, or right-drag) switches the 3D view on; laying the map flat switches it off.
    if (with3D) {
      m.on('pitchend', (e: { originalEvent?: Event }) => {
        if (!e.originalEvent) return;
        const pitch = m.getPitch();
        if (pitch > 20 || pitch < 5) {
          toggleSource.current = 'gesture';
          setIs3D(pitch > 20);
        }
      });
    }
    return () => {
      setMap(null);
      setControlEl(null);
      setToggleEl(null);
      m.remove();
    };
  }, []);

  useEffect(() => {
    if (map) applyBasemap(map, basemap, baseLayers.current);
  }, [map, basemap]);

  // Terrain, relief and sky follow the 3D switch and the basemap.
  useEffect(() => {
    if (!map || !threeD) return;
    applyTerrain(map, is3D, basemap, baseLayers.current);
    map.setSky(skyFor(basemap));
  }, [map, threeD, is3D, basemap]);

  // The camera tilts with the switch (a hand-made tilt is left as it is).
  useEffect(() => {
    if (!map || !threeD) return;
    const byButton = toggleSource.current === 'button';
    toggleSource.current = 'button';
    if (is3D && map.getPitch() < 20) map.easeTo({ pitch: PITCH_3D, bearing: map.getBearing() || -16, duration: 1200 });
    else if (!is3D && byButton && (map.getPitch() > 0 || map.getBearing() !== 0)) map.easeTo({ pitch: 0, bearing: 0, duration: 900 });
  }, [map, threeD, is3D]);

  const padKey = [padding?.top, padding?.right, padding?.bottom, padding?.left].map((v) => v ?? 0).join(',');
  useEffect(() => {
    if (!map) return;
    const [top, right, bottom, left] = padKey.split(',').map(Number) as [number, number, number, number];
    const cur = map.getPadding();
    // setPadding is a jump: only when the panels really changed (e.g. the window crossed the desktop width).
    if (cur.top !== top || cur.right !== right || cur.bottom !== bottom || cur.left !== left) map.setPadding({ top, right, bottom, left });
  }, [map, padKey]);

  // Fit to the bounds whenever they change; back home when they are cleared after a fit.
  const boundsKey = fitBounds ? fitBounds.join(',') : '';
  const hadBounds = useRef(false);
  const homeRef = useRef(home);
  homeRef.current = home;
  useEffect(() => {
    if (!map) return;
    if (fitBounds) map.fitBounds(fitBounds, { padding: 48, maxZoom: 15, ...FLIGHT });
    else if (hadBounds.current && homeRef.current) map.flyTo({ center: homeRef.current.center, zoom: homeRef.current.zoom, ...FLIGHT });
    hadBounds.current = Boolean(fitBounds);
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
        <BasemapContext.Provider value={basemap}>
          <ViewContext.Provider value={threeD && is3D}>{map ? children : null}</ViewContext.Provider>
        </BasemapContext.Provider>
      </MapContext.Provider>
      {toggleEl
        ? createPortal(
            <ViewToggle
              on={is3D}
              onChange={(on) => {
                toggleSource.current = 'button';
                setIs3D(on);
                store3D(on);
              }}
            />,
            toggleEl,
          )
        : null}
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
