/**
 * The API as this website calls it: its own /api, which Next.js forwards to the backend (see next.config.ts). Same
 * address as the pages, so the browser sends the sign-in cookie with every call and keeps it as a first-party cookie.
 */
export const API_URL = '/api';

/** API_URL as a full address, for code that does not run in the page itself (the map loads tiles in a Web Worker). */
export function absoluteApiUrl(): string {
  return typeof window === 'undefined' ? API_URL : `${window.location.origin}${API_URL}`;
}

/** Backend origin, e.g. https://api.geobayan.example (the API lives under /api). */
export const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

/** The backend called directly: only for large uploads (with an upload pass), public images and public map tiles. */
export const DIRECT_API_URL = `${API_ORIGIN}/api`;

/** Public URL of an uploaded image (profile picture, logo). Ids change on every upload, so it caches forever. */
export const mediaUrl = (id: string) => `${DIRECT_API_URL}/media/${id}`;

/** A map style of the deployment's own choice, shown as "Streets" instead of GeoBayan's map (lib/map-style.ts). */
export const MAP_STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || '';
const OSM_RASTER = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const rasterUrl = process.env.NEXT_PUBLIC_RASTER_TILES_URL || '';
/** The same with picture tiles. The OpenStreetMap address does not count: older setups have it as a default value. */
export const OWN_RASTER_URL = rasterUrl === OSM_RASTER ? '' : rasterUrl;
/** Picture tiles for when the vector tiles cannot be reached. */
export const RASTER_TILES_URL = OWN_RASTER_URL || OSM_RASTER;
export const RASTER_ATTRIBUTION = process.env.NEXT_PUBLIC_RASTER_ATTRIBUTION || '© OpenStreetMap contributors';

/** Default map view of the Philippines when settings are not loaded yet. */
export const PH_VIEW = { center: [122.0, 12.3] as [number, number], zoom: 5 };
