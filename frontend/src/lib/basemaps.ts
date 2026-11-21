import { MAP_STYLE_URL, RASTER_TILES_URL } from './config';

export type BasemapId = 'streets' | 'satellite' | 'hybrid' | 'terrain' | 'light' | 'dark';

export interface RasterSpec {
  tiles: string[];
  tileSize: 256 | 512;
  maxzoom: number;
  attribution: string;
}

export interface Basemap {
  id: BasemapId;
  label: string;
  description: string;
  /** Raster tiles; undefined = the deployment's own style (NEXT_PUBLIC_MAP_STYLE_URL / raster URL). */
  raster?: RasterSpec;
  /** Transparent overlays drawn on top of the base (roads and place names for Hybrid). */
  overlays?: RasterSpec[];
  /** Photo imagery: area shading is drawn lighter so the ground stays visible. */
  imagery?: boolean;
  /** Fill under the tiles (some zoom levels leave land transparent). */
  background?: string;
  /** Preview image(s) for the picker, stacked bottom to top. */
  thumb: string[];
}

// Preview tile covering Central Luzon to the Visayas (zoom 6).
const T = { z: 6, x: 53, y: 29 };
const xyz = (url: string) => url.replace('{z}', String(T.z)).replace('{x}', String(T.x)).replace('{y}', String(T.y)).replace('{s}', 'a').replace('{r}', '@2x');

// Esri basemap services: no API key needed; attribution is required.
// (CARTO's free Positron / Dark Matter tiles now return an "API key required" image, so Light/Dark use Esri's canvas maps.)
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const ESRI_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community';
const ESRI_CANVAS_ATTRIBUTION = 'Esri, HERE, Garmin, © OpenStreetMap contributors and the GIS User Community';

const esri = (service: string, maxzoom: number, attribution: string): RasterSpec => ({
  tiles: [`${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`],
  tileSize: 256,
  maxzoom,
  attribution,
});
const esriThumb = (service: string) => `${ESRI}/${service}/MapServer/tile/${T.z}/${T.y}/${T.x}`;

const imagery = esri('World_Imagery', 18, ESRI_ATTRIBUTION);

export const BASEMAPS: Basemap[] = [
  {
    id: 'streets',
    label: 'Streets',
    description: 'Roads, buildings and places',
    thumb: [xyz(MAP_STYLE_URL ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' : RASTER_TILES_URL)],
  },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Aerial and satellite photos',
    raster: imagery,
    imagery: true,
    thumb: [esriThumb('World_Imagery')],
  },
  {
    id: 'hybrid',
    label: 'Hybrid',
    description: 'Satellite with roads and names',
    raster: imagery,
    overlays: [esri('Reference/World_Transportation', 18, ESRI_ATTRIBUTION), esri('Reference/World_Boundaries_and_Places', 18, ESRI_ATTRIBUTION)],
    imagery: true,
    thumb: [esriThumb('World_Imagery'), esriThumb('Reference/World_Boundaries_and_Places')],
  },
  {
    id: 'terrain',
    label: 'Terrain',
    description: 'Contours, hills and rivers',
    raster: {
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 17,
      attribution: 'Map data © OpenStreetMap contributors, SRTM · Style © OpenTopoMap (CC-BY-SA)',
    },
    thumb: [`https://a.tile.opentopomap.org/${T.z}/${T.x}/${T.y}.png`],
  },
  {
    id: 'light',
    label: 'Light',
    description: 'Quiet gray background for data',
    raster: esri('Canvas/World_Light_Gray_Base', 16, ESRI_CANVAS_ATTRIBUTION),
    overlays: [esri('Canvas/World_Light_Gray_Reference', 16, ESRI_CANVAS_ATTRIBUTION)],
    background: '#efefef', // land color of the canvas tiles
    thumb: [esriThumb('Canvas/World_Light_Gray_Base'), esriThumb('Canvas/World_Light_Gray_Reference')],
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Night mode',
    raster: esri('Canvas/World_Dark_Gray_Base', 16, ESRI_CANVAS_ATTRIBUTION),
    overlays: [esri('Canvas/World_Dark_Gray_Reference', 16, ESRI_CANVAS_ATTRIBUTION)],
    background: '#47474a', // land color of the canvas tiles
    thumb: [esriThumb('Canvas/World_Dark_Gray_Base'), esriThumb('Canvas/World_Dark_Gray_Reference')],
  },
];

export const BASEMAP_IDS = BASEMAPS.map((b) => b.id);
export const isBasemapId = (v: unknown): v is BasemapId => typeof v === 'string' && (BASEMAP_IDS as string[]).includes(v);
export const basemapById = (id: BasemapId): Basemap => BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0]!;

const STORAGE_KEY = 'gb.basemap';

/** The basemap this browser picked last (any map), if any. */
export function storedBasemap(): BasemapId | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return isBasemapId(v) ? v : null;
  } catch {
    return null;
  }
}

export function storeBasemap(id: BasemapId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}
