import { MAP_STYLE_URL, OWN_RASTER_URL } from './config';
import darkDay from '@/components/map/previews/dark.webp';
import lightDay from '@/components/map/previews/light.webp';
import terrainDay from '@/components/map/previews/terrain-light.webp';
import terrainNight from '@/components/map/previews/terrain-dark.webp';

export type BasemapId = 'streets' | 'satellite' | 'hybrid' | 'terrain' | 'light' | 'dark';

export interface Basemap {
  id: BasemapId;
  label: string;
  description: string;
  /** GeoBayan's own drawn map (lib/map-style.ts), or aerial photos. */
  ground: 'drawn' | 'photo';
  /** Always day or always night; left out, the map follows the website's theme. */
  tone?: 'light' | 'dark';
  /** Elevation in colors, with hills shaded. */
  relief?: boolean;
  /** Roads and names over the photos. */
  names?: boolean;
  /** Preview for the picker, by day and by night. */
  thumb: { light: string; dark: string };
}

// Esri basemap services: no API key needed; attribution is required.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

export const IMAGERY = {
  tiles: [`${ESRI}/{z}/{y}/{x}`],
  tileSize: 256,
  maxzoom: 18,
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community',
};

/** Manila Bay. */
const photo = `${ESRI}/10/470/856`;

export const BASEMAPS: Basemap[] = [
  {
    id: 'streets',
    label: 'Streets',
    description: 'Roads and places, by day or night',
    ground: 'drawn',
    thumb: { light: lightDay.src, dark: darkDay.src },
  },
  { id: 'satellite', label: 'Satellite', description: 'Aerial and satellite photos', ground: 'photo', thumb: { light: photo, dark: photo } },
  { id: 'hybrid', label: 'Hybrid', description: 'Satellite with roads and names', ground: 'photo', names: true, thumb: { light: photo, dark: photo } },
  {
    id: 'terrain',
    label: 'Terrain',
    description: 'Elevation, hills and rivers',
    ground: 'drawn',
    relief: true,
    thumb: { light: terrainDay.src, dark: terrainNight.src },
  },
  { id: 'light', label: 'Light', description: 'Always the day map', ground: 'drawn', tone: 'light', thumb: { light: lightDay.src, dark: lightDay.src } },
  { id: 'dark', label: 'Dark', description: 'Always the night map', ground: 'drawn', tone: 'dark', thumb: { light: darkDay.src, dark: darkDay.src } },
];

/** The deployment brings its own map for "Streets" (NEXT_PUBLIC_MAP_STYLE_URL or its own raster tiles). */
export const HAS_OWN_MAP = Boolean(MAP_STYLE_URL || OWN_RASTER_URL);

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
