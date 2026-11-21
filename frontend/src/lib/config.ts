/** Backend origin, e.g. https://api.geobayan.example (the API lives under /api). */
export const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
export const API_URL = `${API_ORIGIN}/api`;

/** Public URL of an uploaded image (profile picture, logo). Ids change on every upload, so it caches forever. */
export const mediaUrl = (id: string) => `${API_URL}/media/${id}`;

export const MAP_STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || '';
export const RASTER_TILES_URL =
  process.env.NEXT_PUBLIC_RASTER_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const RASTER_ATTRIBUTION = process.env.NEXT_PUBLIC_RASTER_ATTRIBUTION || '© OpenStreetMap contributors';

/** Default map view of the Philippines when settings are not loaded yet. */
export const PH_VIEW = { center: [122.0, 12.3] as [number, number], zoom: 5 };
