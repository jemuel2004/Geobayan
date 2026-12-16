'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import clsx from 'clsx';
import * as maplibregl from 'maplibre-gl';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { basemapById, HAS_OWN_MAP, IMAGERY, isBasemapId, storeBasemap, storedBasemap, type Basemap, type BasemapId } from '@/lib/basemaps';
import { MAP_STYLE_URL, PH_VIEW, RASTER_ATTRIBUTION, RASTER_TILES_URL } from '@/lib/config';
import { useGraphics } from '@/lib/graphics';
import { settingValue, usePublicConfig } from '@/lib/hooks';
import { BASE, buildingLayer, fontFaces, GLYPHS, groundLayers, lightFor, mapGround, nameLayers, skyFor, TILES, tileSource, type MapTone } from '@/lib/map-style';
import { useTheme } from '@/lib/theme';
import { BasemapSwitcher } from './basemap-switcher';
import { landOf, showLand, zoomToFit, type BBox, type Land } from './camera';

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

/** The map, or null until it is ready (in a footer, which is there from the start). */
export const useMapOrNull = (): maplibregl.Map | null => useContext(MapContext);

/** The map instance (inside <MapView> children, available once the style has loaded). */
export function useMap(): maplibregl.Map {
  const map = useContext(MapContext);
  if (!map) throw new Error('useMap must be used inside <MapView>');
  return map;
}

interface MapLook {
  basemap: Basemap;
  tone: MapTone;
  /** Areas rise by their value: the tilted view of a drawn map. Over photos and terrain the land itself has heights. */
  raised: boolean;
  /** From this zoom on the raised areas have sunk back into the map; points on the ground are readable again. */
  raisedUntil: number;
  /** Up to this zoom a shaded area is seen as a whole and its color tells how many facilities it has. */
  areasUntil: number;
  setAreasUntil: (zoom: { raised: number; shaded: number }) => void;
  /** What an area layer has fitted the map to; tilting the map keeps it in view. */
  fitted: RefObject<BBox | null>;
}
const LookContext = createContext<MapLook>({ basemap: basemapById('streets'), tone: 'light', raised: false, raisedUntil: 0, areasUntil: 0, setAreasUntil: () => {}, fitted: { current: null } });

/** How the map is shown at the moment; layers adapt to it. */
export const useMapLook = (): MapLook => useContext(LookContext);

/**
 * Invisible layers that keep the order: the ground, then areas, then names, then facilities. Area layers are added
 * before AREAS, names before NAMES; facilities and markers go on top.
 */
const GROUND = 'gb-slot-ground';
export const AREAS = 'gb-slot-areas';
export const NAMES = 'gb-slot-names';
const slots = [GROUND, AREAS, NAMES].map((id): maplibregl.LayerSpecification => ({ id, type: 'background', layout: { visibility: 'none' } }));

/** Elevation for relief shading and 3D terrain: AWS Open Data terrain tiles (Terrarium encoding, no key). */
const elevation: maplibregl.RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxzoom: 13,
  encoding: 'terrarium',
  attribution: 'Elevation: Mapzen; SRTM and GMTED2010 courtesy of the U.S. Geological Survey',
};
/** Two sources, as MapLibre advises when the terrain and its shading use the same tiles. */
const TERRAIN = 'gb-terrain';
const SHADE = 'gb-shade';
const PHOTO = 'gb-photo';
const PICTURES = 'gb-pictures';
const SOURCES: Record<string, () => maplibregl.SourceSpecification> = {
  [TILES]: tileSource,
  [TERRAIN]: () => elevation,
  [SHADE]: () => elevation,
  [PHOTO]: () => ({ type: 'raster', ...IMAGERY }),
  [PICTURES]: () => ({ type: 'raster', tiles: [RASTER_TILES_URL], tileSize: 256, maxzoom: 19, attribution: RASTER_ATTRIBUTION }),
};
/** Zoomed out the map is a globe, from region level down it is flat; only there the land rises. */
const GLOBE_UNTIL = 6.5;
const FLAT_FROM = 7.5;
const BUILDINGS = `${BASE}building-3d`;
const PLACE_NAMES = new Set(['city', 'town', 'small'].map((kind) => `${BASE}${kind}-name`));

/**
 * The tilted view: far enough over to show heights, not so far that the back of the map disappears. Less on an upright
 * phone, where the country, which is tall itself, then fills the screen.
 */
const tilted = ({ clientWidth, clientHeight }: HTMLElement) => ({ pitch: clientWidth < clientHeight ? 42 : 52, bearing: -14 });
const FLAT = { pitch: 0, bearing: 0 };
const STORAGE_3D = 'gb.map3d';

function stored3D(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_3D);
    return value === null ? null : value === '1';
  } catch {
    return null;
  }
}

function store3D(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_3D, on ? '1' : '0');
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

/** The vector tiles could not be reached: picture tiles take their place until the page is loaded again. */
let tilesDown = false;

const isOwn = (basemap: Basemap) => HAS_OWN_MAP && basemap.id === 'streets';

type Layers = maplibregl.LayerSpecification[];

/** All layers GeoBayan draws for a basemap, by the slot they go into. */
function layersOf(basemap: Basemap, tone: MapTone): { ground: Layers; areas: Layers; names: Layers } {
  const pictures: Layers = [{ id: `${BASE}pictures`, type: 'raster', source: PICTURES }];
  const photo: Layers = basemap.ground === 'photo' ? [{ id: `${BASE}photo`, type: 'raster', source: PHOTO }] : [];
  if (isOwn(basemap)) return { ground: MAP_STYLE_URL ? [] : pictures, areas: [], names: [] };
  if (tilesDown) return { ground: photo.length ? photo : pictures, areas: [], names: [] };
  const drawn = basemap.ground === 'drawn' || Boolean(basemap.names);
  return {
    ground: drawn ? [...photo, ...groundLayers(tone, basemap.relief ? { source: SHADE } : undefined)] : photo,
    areas: [buildingLayer(tone)],
    names: drawn ? nameLayers(tone) : [],
  };
}

function needSource(map: maplibregl.Map, id: string): void {
  if (!map.getSource(id)) map.addSource(id, SOURCES[id]!());
}

interface OwnLayer {
  id: string;
  visibility: 'visible' | 'none';
}

/** Puts the layers of a basemap under, between and over the data, which stays as it is. */
function applyBasemap(map: maplibregl.Map, basemap: Basemap, tone: MapTone, own: OwnLayer[]): void {
  for (const layer of map.getStyle().layers) if (layer.id.startsWith(BASE)) map.removeLayer(layer.id);
  for (const l of own) map.setLayoutProperty(l.id, 'visibility', isOwn(basemap) ? l.visibility : 'none');
  const { ground, areas, names } = layersOf(basemap, tone);
  const add = (layers: Layers, slot: string) => {
    for (const layer of layers) {
      if ('source' in layer && typeof layer.source === 'string') needSource(map, layer.source);
      map.addLayer(layer, slot);
    }
  };
  add(ground, GROUND);
  add(areas, AREAS);
  add(names, NAMES);
}

/** Day to night on the same map: only the colors change, without loading anything. */
function repaint(map: maplibregl.Map, basemap: Basemap, tone: MapTone): void {
  const { ground, areas, names } = layersOf(basemap, tone);
  for (const layer of [...ground, ...areas, ...names]) {
    if (!map.getLayer(layer.id)) continue;
    for (const [key, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, key as never, value as never);
  }
}

/** The 2D / 3D switch in the map's control stack. */
function ViewSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div role="group" aria-label="Map view" className="gb-map-box flex flex-col p-[3px] font-sans">
      {[false, true].map((value) => (
        <button
          key={String(value)}
          type="button"
          onClick={() => onChange(value)}
          aria-pressed={on === value}
          aria-label={value ? '3D view' : '2D view'}
          title={value ? '3D view: tilt the map and raise each area by its value' : '2D view: flat, seen from above'}
          className="rounded-[9px]"
        >
          {/* The colors are on this element: MapLibre's stylesheet recolors buttons under the pointer. */}
          <span
            className={clsx(
              'grid size-[30px] place-items-center rounded-[9px] text-[12px] font-bold transition-colors pointer-coarse:h-9 pointer-coarse:w-[38px] pointer-coarse:text-[13px]',
              on === value ? 'bg-brand-600 text-white' : 'text-stone-600 hover:text-ink',
            )}
          >
            {value ? '3D' : '2D'}
          </span>
        </button>
      ))}
    </div>
  );
}

/** In place of a map that this browser cannot draw; the page around it goes on working. */
function NoMap() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pb-[var(--map-bottom,0px)] pl-[var(--map-left,0px)]">
      <p className="m-4 max-w-xs text-pretty rounded-xl bg-surface px-4 py-3 text-sm leading-relaxed text-stone-600 ring-1 ring-sand-200">
        <span className="block font-semibold text-ink">This browser cannot draw the map</span>
        It needs WebGL 2, which often only has to be switched on: look for “graphics acceleration” in the browser’s settings. Everything else on this page works without it.
      </p>
    </div>
  );
}

export interface MapViewProps {
  center?: [number, number];
  zoom?: number;
  /** Fits the map to this land whenever the value changes. */
  fitBounds?: Land | null;
  /** Free space above that land, e.g. for pins that stand on it. */
  fitAbove?: number;
  /**
   * Center and zoom mean land to show rather than an exact view: it fits the map at hand, a phone too, and the camera
   * returns to it when fitBounds goes back to null.
   */
  home?: boolean;
  /** The 2D / 3D switch (tilt, raised areas, buildings, terrain), the globe when zoomed out and the sky. */
  threeD?: boolean;
  /** Opens in 3D or flat, whatever this browser showed last. */
  start3D?: boolean;
  /** Opens in 3D for everyone who has not chosen the flat map before. */
  prefer3D?: boolean;
  /** The locate-me button (the browser asks for permission first). */
  locate?: boolean;
  onLocate?: (p: { lon: number; lat: number }) => void;
  /** Space covered by panels drawn over the map: centering and zooming keep clear of it. */
  padding?: Partial<maplibregl.PaddingOptions>;
  /** Show the Streets / Satellite / Terrain… picker (default true). */
  basemapControl?: boolean;
  /** The full-screen button (default true). */
  fullscreen?: boolean;
  /** Force a basemap (e.g. a settings preview) instead of the remembered/default one. */
  basemap?: BasemapId;
  /** A picture of the map: no gestures and no buttons, so it never traps a scrolling finger. */
  still?: boolean;
  onClick?: (e: maplibregl.MapMouseEvent) => void;
  className?: string;
  children?: ReactNode;
  /** Under the map, e.g. a legend. It can use the hooks of the map. */
  footer?: ReactNode;
}

const sides = (p?: Partial<maplibregl.PaddingOptions>) => ({ top: p?.top ?? 0, right: p?.right ?? 0, bottom: p?.bottom ?? 0, left: p?.left ?? 0 });

export function MapView({
  center = PH_VIEW.center,
  zoom = PH_VIEW.zoom,
  fitBounds,
  fitAbove = 0,
  home = false,
  threeD = false,
  start3D,
  prefer3D = false,
  locate = false,
  onLocate,
  padding,
  basemapControl = true,
  fullscreen = true,
  basemap: forcedBasemap,
  still = false,
  onClick,
  className,
  children,
  footer,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const [controlEl, setControlEl] = useState<HTMLElement | null>(null);
  const [toggleEl, setToggleEl] = useState<HTMLElement | null>(null);
  const located = useRef(onLocate);
  located.current = onLocate;
  const paddingRef = useRef(padding);
  paddingRef.current = padding;

  // 3D: as the page asks, else this browser's last choice (maps are only drawn in the browser).
  const [is3D, setIs3D] = useState(() => threeD && (start3D ?? stored3D() ?? prefer3D));
  const tiltedByHand = useRef(false);
  const change3D = (on: boolean) => {
    tiltedByHand.current = false;
    setIs3D(on);
    store3D(on);
  };
  const initial = useRef({ center, zoom, home, basemapControl, fullscreen, threeD, locate, is3D, still });

  // Basemap: this browser's last choice, else the default set in Settings > Map.
  const { data: cfg } = usePublicConfig();
  const configured = settingValue<string>(cfg?.data, 'map.default_basemap', 'streets');
  const [chosen, setChosen] = useState<BasemapId | null>(storedBasemap);
  const basemapId: BasemapId = forcedBasemap ?? chosen ?? (isBasemapId(configured) ? configured : 'streets');
  const basemap = basemapById(basemapId);
  const { theme } = useTheme();
  const tone: MapTone = basemap.ground === 'photo' ? 'photo' : basemap.tone ?? theme;
  const shownHome = useRef('');
  const movedByHand = useRef(false);
  const ownLayers = useRef<OwnLayer[]>([]);
  const [fallback, setFallback] = useState(tilesDown);

  const ready = useGraphics();
  useEffect(() => {
    if (!ready || !containerRef.current) return;
    configureWorker();
    const start = initial.current;
    let m: maplibregl.Map;
    try {
      // Tiles from the GeoBayan API come from the website's own address, so the browser adds the sign-in cookie itself.
      m = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLE_URL || { version: 8, glyphs: GLYPHS, 'font-faces': fontFaces(), sources: {}, layers: [] },
        center: start.center,
        zoom: start.zoom,
        ...(start.is3D ? tilted(containerRef.current) : FLAT),
        maxPitch: 70,
        interactive: !start.still,
        attributionControl: { compact: true },
        locale: { 'Map.Title': 'Interactive map' },
      });
    } catch (error) {
      if (!(error instanceof maplibregl.GPUInitializationError)) throw error;
      setFailed(true);
      return;
    }
    const addElementControl = (set: (el: HTMLElement) => void) => {
      const el = document.createElement('div');
      el.className = 'maplibregl-ctrl';
      m.addControl({ onAdd: () => el, onRemove: () => el.remove() }, 'top-right');
      set(el);
    };
    if (start.threeD && !start.still) addElementControl(setToggleEl);
    if (!start.still) m.addControl(new maplibregl.NavigationControl({ visualizePitch: start.threeD }), 'top-right');
    if (start.locate) {
      const geolocate = new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true, timeout: 10_000 },
        fitBoundsOptions: { maxZoom: 15 },
      });
      geolocate.on('geolocate', (e) => located.current?.({ lon: e.coords.longitude, lat: e.coords.latitude }));
      m.addControl(geolocate, 'top-right');
    }
    if (start.basemapControl && !start.still) addElementControl(setControlEl);
    if (start.fullscreen && !start.still) m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    if (!start.still) m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

    // The compass shows up once there is something to turn back.
    const turned = () => m.getContainer().classList.toggle('gb-map-turned', Math.abs(m.getBearing()) > 0.5 || m.getPitch() > 0.5);

    // As soon as layers can be added, not only once the first tiles are there: the data does not wait for them.
    m.once('style.load', () => {
      ownLayers.current = m.getStyle().layers.map((l) => ({ id: l.id, visibility: m.getLayoutProperty(l.id, 'visibility') === 'none' ? 'none' : 'visible' }));
      for (const slot of slots) m.addLayer(slot);
      // Zoomed out, the country lies on a globe; from region level down the map is flat as usual. (The library's own
      // 'globe' turns flat only at zoom 12: low raised areas then have holes, where the curved ground comes through.)
      if (start.threeD) m.setProjection({ type: ['interpolate', ['linear'], ['zoom'], GLOBE_UNTIL, 'vertical-perspective', FLAT_FROM, 'mercator'] });
      // Padding before any layer moves the camera: setting it later interrupts a flight in progress.
      m.setPadding(sides(paddingRef.current));
      if (start.home) {
        const land = landOf(start.center, start.zoom);
        shownHome.current = land.join();
        showLand(m, land, { margin: 16, jump: true });
      }
      turned();
      setMap(m);
    });
    m.on('movestart', (e: { originalEvent?: Event }) => {
      if (e.originalEvent) movedByHand.current = true;
    });
    m.on('error', (e) => {
      const source = (e as { sourceId?: string }).sourceId === TILES ? (m.getSource(TILES) as maplibregl.VectorTileSource | undefined) : undefined;
      if (source && !source.tiles?.length) {
        tilesDown = true;
        setFallback(true);
      } else console.warn('[map]', e.error.message);
    });
    m.on('rotate', turned);
    m.on('pitch', turned);
    // Where they would take the room of the legend, the credits fold behind their (i) button once the map is ready,
    // as MapLibre does on the first drag.
    m.once('idle', () => {
      if (m.getCanvasContainer().offsetWidth - (paddingRef.current?.left ?? 0) > 860) return;
      m.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')?.classList.remove('maplibregl-compact-show');
    });
    // Tilting by hand (two fingers, or right-drag) switches the 3D view on; laying the map flat switches it off.
    if (start.threeD) {
      m.on('pitchend', (e: { originalEvent?: Event }) => {
        if (!e.originalEvent) return;
        const pitch = m.getPitch();
        if (pitch > 20 || pitch < 5) {
          tiltedByHand.current = true;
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
  }, [ready]);

  // The basemap. A change of the theme alone repaints it in place.
  const shown = useRef<{ map: maplibregl.Map; key: string } | null>(null);
  useEffect(() => {
    if (!map) return;
    const key = `${basemap.id} ${fallback}`;
    if (shown.current?.map === map && shown.current.key === key) repaint(map, basemap, tone);
    else applyBasemap(map, basemap, tone, ownLayers.current);
    shown.current = { map, key };
    map.setLight(lightFor(tone));
  }, [map, basemap, tone, fallback]);

  // 3D: raised areas and buildings on drawn maps; the land itself on photos and terrain.
  const landscape = basemap.ground === 'photo' || Boolean(basemap.relief);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!map) return;
    const read = () => setNear(map.getZoom() >= FLAT_FROM);
    read();
    map.on('zoom', read);
    return () => {
      map.off('zoom', read);
    };
  }, [map]);
  useEffect(() => {
    if (!map) return;
    if (map.getLayer(BUILDINGS)) map.setLayoutProperty(BUILDINGS, 'visibility', is3D ? 'visible' : 'none');
    if (is3D && landscape && near) {
      needSource(map, TERRAIN);
      map.setTerrain({ source: TERRAIN, exaggeration: 1.6 });
    } else if (map.getTerrain()) map.setTerrain(null);
    map.setSky(skyFor(tone));
  }, [map, is3D, landscape, near, basemap, tone, fallback]);

  const [{ raised: raisedUntil, shaded: areasUntil }, setAreasUntil] = useState({ raised: 0, shaded: 0 });
  const raised = threeD && is3D && !landscape;
  // The names of cities and towns lie on the ground, under raised areas, which carry names of their own: they wait
  // until the areas have sunk.
  useEffect(() => {
    if (!map) return;
    const from = raised ? raisedUntil : 0;
    for (const { id, minzoom = 0, maxzoom = 24 } of layersOf(basemap, tone).names) {
      if (PLACE_NAMES.has(id) && map.getLayer(id)) map.setLayerZoomRange(id, Math.max(minzoom, from), Math.max(maxzoom, from));
    }
  }, [map, raised, raisedUntil, basemap, tone, fallback]);

  // Fit to the bounds whenever they change; back home when they are cleared after a fit.
  const homeLand = useMemo(() => (home ? landOf(center, zoom) : null), [home, center, zoom]);
  const fitted = useRef<BBox | null>(null);
  const wanted = useRef<{ land: Land | null; margin: number; above: number }>({ land: null, margin: 16, above: 0 });
  wanted.current = fitBounds ? { land: fitBounds, margin: 48, above: fitAbove } : { land: homeLand, margin: 16, above: 0 };

  // The camera tilts with the switch (a hand-made tilt is left as it is) and keeps the land in view.
  useEffect(() => {
    if (!map || !threeD || tiltedByHand.current) return;
    const pose = is3D ? tilted(map.getContainer()) : FLAT;
    if (Math.abs(map.getPitch() - pose.pitch) < 1 && Math.abs(map.getBearing() - pose.bearing) < 1) return;
    const land = wanted.current.land ?? fitted.current;
    // Only while the land still fills the map: someone who has zoomed into a street stays there.
    if (land && map.getZoom() < zoomToFit(map, land) + 1.2) showLand(map, land, { ...pose, margin: wanted.current.margin, above: wanted.current.above });
    else map.easeTo({ ...pose, duration: 1000 });
  }, [map, threeD, is3D]);

  const padKey = Object.values(sides(padding)).join(',');
  useEffect(() => {
    if (!map) return;
    const [top, right, bottom, left] = padKey.split(',').map(Number) as [number, number, number, number];
    const cur = sides(map.getPadding());
    // setPadding is a jump: only when the panels really changed (e.g. the window crossed the desktop width).
    if (cur.top !== top || cur.right !== right || cur.bottom !== bottom || cur.left !== left) map.setPadding({ top, right, bottom, left });
  }, [map, padKey]);

  const boundsKey = fitBounds ? fitBounds.join(',') : '';
  const hadBounds = useRef(false);
  useEffect(() => {
    if (!map) return;
    const { land, margin, above } = wanted.current;
    // Single places can be a few steps apart; an area is never worth a view of one street.
    if (land && (boundsKey || hadBounds.current)) showLand(map, land, { margin, above, maxZoom: typeof land[0] === 'number' ? 15 : 17.5 });
    hadBounds.current = Boolean(boundsKey);
  }, [map, boundsKey]);

  // The starting view of Settings > Map can arrive after the map: it moves there unless someone is already using it.
  useEffect(() => {
    const key = homeLand?.join() ?? '';
    if (!map || !homeLand || boundsKey || movedByHand.current || key === shownHome.current) return;
    shownHome.current = key;
    showLand(map, homeLand, { margin: 16 });
  }, [map, homeLand, boundsKey]);

  useEffect(() => {
    if (!map || !onClick) return;
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [map, onClick]);

  const look = useMemo<MapLook>(() => ({ basemap, tone, raised, raisedUntil, areasUntil, setAreasUntil, fitted }), [basemap, tone, raised, raisedUntil, areasUntil]);

  const view = (
    <div data-tone={tone} data-ready={map || failed ? '' : undefined} className={clsx('gb-map relative overflow-hidden', className)} style={{ background: mapGround(tone) }}>
      {/* Inline style on purpose: maplibre-gl.css sets `.maplibregl-map { position: relative }`
          on this element, which would override a utility class and collapse its height. */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      {map ? children : failed ? <NoMap /> : null}
      {toggleEl ? createPortal(<ViewSwitch on={is3D} onChange={change3D} />, toggleEl) : null}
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
  return (
    <MapContext.Provider value={map}>
      <LookContext.Provider value={look}>
        {view}
        {footer}
      </LookContext.Provider>
    </MapContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Helpers shared by layer components
// ---------------------------------------------------------------------------

/** Layers of facility-layer.tsx that can be pointed at and clicked. */
export const FACILITY_LAYERS = { points: 'facility-points', others: 'facility-others', groups: 'facility-clusters' } as const;

/**
 * The facility, or group of facilities, under the pointer. A finger need not hit a small dot exactly; from afar it
 * has to come closer, or the area between many dots could not be tapped.
 */
export function facilityAt(map: maplibregl.Map, { x, y }: { x: number; y: number }): maplibregl.MapGeoJSONFeature | null {
  const layers = Object.values(FACILITY_LAYERS).filter((id) => map.getLayer(id));
  if (!layers.length) return null;
  const reach = window.matchMedia('(pointer: coarse)').matches ? (map.getZoom() < 13 ? 5 : 14) : 3;
  let nearest: { feature: maplibregl.MapGeoJSONFeature; away: number } | null = null;
  for (const feature of map.queryRenderedFeatures([[x - reach, y - reach], [x + reach, y + reach]], { layers })) {
    if (feature.geometry.type !== 'Point') continue;
    const p = map.project(feature.geometry.coordinates as [number, number]);
    const away = Math.hypot(p.x - x, p.y - y);
    if (!nearest || away < nearest.away) nearest = { feature, away };
  }
  return nearest?.feature ?? null;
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

type CircleLayer = Extract<maplibregl.LayerSpecification, { type: 'circle' }>;
/** Data-driven paint values (MapLibre validates expressions at runtime). */
export type CircleColor = NonNullable<NonNullable<CircleLayer['paint']>['circle-color']>;
export type CircleRadius = NonNullable<NonNullable<CircleLayer['paint']>['circle-radius']>;
