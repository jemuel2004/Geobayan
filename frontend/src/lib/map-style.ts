import type * as maplibregl from 'maplibre-gl';

/*
 * GeoBayan's own basemap, drawn in the browser from open vector tiles (OpenFreeMap: OpenStreetMap data in the
 * OpenMapTiles schema, no key, no limits): sharp on every screen, in the colors of the website, by day and by night.
 * It stays quiet, because the data on top is what counts: no shops, no icons, names only inside the Philippines.
 */

/** day and night, or roads and names alone over aerial photos. */
export type MapTone = 'light' | 'dark' | 'photo';

export const TILES = 'gb-tiles';
const TILES_URL = 'https://tiles.openfreemap.org/planet';
/** Map fonts for names and for numbers of our own layers. */
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const REGULAR = ['Noto Sans Regular'];
export const LABEL_FONT = ['Noto Sans Bold'];
const ITALIC = ['Noto Sans Italic'];
/**
 * Names and numbers on the map are set in the typeface of the website. These files stand in for the map fonts above,
 * letter by letter; what they do not have (other scripts) still comes from there.
 */
const LATIN = ['U+20-FF', 'U+152-153', 'U+160-161', 'U+178', 'U+17D-17E', 'U+2013-2014', 'U+2018-2019', 'U+201C-201D', 'U+2022', 'U+2026', 'U+2212'];
export const fontFaces = (): maplibregl.FontFacesSpecification => ({
  [REGULAR[0]!]: [{ url: new URL('../components/map/fonts/plus-jakarta-sans-500.woff2', import.meta.url).href, 'unicode-range': LATIN }],
  [LABEL_FONT[0]!]: [{ url: new URL('../components/map/fonts/plus-jakarta-sans-700.woff2', import.meta.url).href, 'unicode-range': LATIN }],
});

export const tileSource = (): maplibregl.VectorSourceSpecification => ({ type: 'vector', url: TILES_URL });

interface Inks {
  land: string;
  wood: string;
  grass: string;
  sand: string;
  urban: string;
  /** Grounds of schools and hospitals. */
  civic: string;
  water: string;
  river: string;
  casing: string;
  road: string;
  mainRoad: string;
  motorway: string;
  rail: string;
  building: string;
  buildingEdge: string;
  building3D: string;
  border: string;
  city: string;
  town: string;
  small: string;
  roadName: string;
  waterName: string;
  halo: string;
  haloWidth: number;
}

const INKS: Record<MapTone, Inks> = {
  light: {
    land: '#fbfaf6',
    wood: '#e8efe1',
    grass: '#eff3e6',
    sand: '#f6eedb',
    urban: '#f4f1e8',
    civic: '#f1ebdb',
    water: '#dfebe9',
    river: '#c9dcdb',
    casing: '#e0dacb',
    road: '#ffffff',
    mainRoad: '#ffffff',
    motorway: '#fff0c9',
    rail: '#d2cdbf',
    building: '#efeae0',
    buildingEdge: '#e2dccd',
    building3D: '#ebe5d8',
    border: '#9fb3b3',
    city: '#23434a',
    town: '#33505a',
    small: '#5b6f72',
    roadName: '#7b8483',
    waterName: '#5f9299',
    // Wide enough for a name to stay readable on the darkest shading.
    halo: 'rgba(255,255,255,0.94)',
    haloWidth: 1.9,
  },
  dark: {
    land: '#10282e',
    wood: '#123131',
    grass: '#132e31',
    sand: '#1b3337',
    urban: '#143036',
    civic: '#17363c',
    water: '#07191d',
    river: '#0c252b',
    casing: '#0b2025',
    road: '#1f3f47',
    mainRoad: '#2b4d56',
    motorway: '#4a5f58',
    rail: '#27464d',
    building: '#17363d',
    buildingEdge: '#20424a',
    building3D: '#24474f',
    border: '#4f6d73',
    city: '#d6e2e0',
    town: '#bccbca',
    small: '#93a9aa',
    roadName: '#7f9799',
    waterName: '#4f828a',
    halo: 'rgba(7,24,28,0.9)',
    haloWidth: 1.8,
  },
  // Only the roads and the names of this one are drawn.
  photo: {
    land: '#0b2a38',
    wood: '#0b2a38',
    grass: '#0b2a38',
    sand: '#0b2a38',
    urban: '#0b2a38',
    civic: '#0b2a38',
    water: '#0b2a38',
    river: '#0b2a38',
    casing: 'rgba(8,24,30,0.35)',
    road: 'rgba(255,255,255,0.5)',
    mainRoad: 'rgba(255,255,255,0.7)',
    motorway: 'rgba(255,226,140,0.85)',
    rail: 'rgba(255,255,255,0.35)',
    building: '#0b2a38',
    buildingEdge: '#0b2a38',
    building3D: '#e8e6df',
    border: 'rgba(255,255,255,0.8)',
    city: '#ffffff',
    town: '#ffffff',
    small: '#f1f5f4',
    roadName: '#ffffff',
    waterName: '#d7eef1',
    halo: 'rgba(6,24,30,0.82)',
    haloWidth: 1.5,
  },
};

/** The map before any tile has arrived, and the sea of the globe. */
export const mapGround = (tone: MapTone) => INKS[tone].land;

type Layer = maplibregl.LayerSpecification;
type Expression = maplibregl.ExpressionSpecification;

/** Ids of all layers of the basemap start with this. */
export const BASE = 'gb-base-';

const any = (key: string, ...values: string[]) => ['match', ['get', key], values, true, false] as unknown as maplibregl.FilterSpecification;
const both = (...filters: unknown[]) => ['all', ...filters] as unknown as maplibregl.FilterSpecification;
/** Grows with the zoom: 12, 1, 14, 3 = 1px at zoom 12, 3px at zoom 14. */
const zoomed = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as unknown as Expression;
const fade = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as Expression;

const ROADS: { id: string; classes: string[]; from: number; ink: 'road' | 'mainRoad' | 'motorway'; width: number[] }[] = [
  { id: 'service', classes: ['service', 'track', 'bridge', 'pier'], from: 14.5, ink: 'road', width: [14.5, 0.6, 16, 2.2, 18, 8] },
  { id: 'minor', classes: ['minor', 'busway', 'raceway'], from: 12, ink: 'road', width: [12, 0.5, 14, 2, 16, 6, 18, 17] },
  { id: 'secondary', classes: ['secondary', 'tertiary'], from: 9, ink: 'road', width: [9, 0.5, 11, 1.2, 14, 4, 16, 9, 18, 21] },
  { id: 'primary', classes: ['primary', 'trunk'], from: 7, ink: 'mainRoad', width: [7, 0.5, 9, 1.1, 11, 2, 14, 5.2, 16, 11, 18, 25] },
  { id: 'motorway', classes: ['motorway'], from: 7, ink: 'motorway', width: [7, 0.8, 9, 1.5, 11, 2.6, 14, 6.4, 16, 13, 18, 28] },
];

const roadLayers = (c: Inks): Layer[] => [
  // All edges first, then all surfaces: crossings join instead of cutting each other.
  ...ROADS.filter((r) => r.id !== 'service').map(
    (r): Layer => ({
      id: `${BASE}${r.id}-edge`,
      type: 'line',
      source: TILES,
      'source-layer': 'transportation',
      minzoom: Math.max(r.from, 10),
      filter: any('class', ...r.classes),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': c.casing,
        'line-width': zoomed(...r.width.map((v, i) => (i % 2 ? v + (r.width[i - 1]! < 12 ? 0.8 : 1.6) : v))),
        'line-opacity': fade(Math.max(r.from, 10), 0, Math.max(r.from, 10) + 1, 1),
      },
    }),
  ),
  ...ROADS.map(
    (r): Layer => ({
      id: `${BASE}${r.id}`,
      type: 'line',
      source: TILES,
      'source-layer': 'transportation',
      minzoom: r.from,
      filter: any('class', ...r.classes),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': r.from < 10 ? (['interpolate', ['linear'], ['zoom'], 9, c.casing, 11, c[r.ink]] as unknown as Expression) : c[r.ink],
        'line-width': zoomed(...r.width),
        'line-opacity': fade(r.from, 0, r.from + 0.8, 1),
      },
    }),
  ),
  {
    id: `${BASE}rail`,
    type: 'line',
    source: TILES,
    'source-layer': 'transportation',
    minzoom: 11,
    filter: any('class', 'rail', 'transit'),
    paint: { 'line-color': c.rail, 'line-width': zoomed(11, 0.6, 15, 1.8, 18, 3), 'line-dasharray': [3, 1.5] },
  },
];

/** Everything that lies under the data: land, water, roads and the plans of buildings. */
export function groundLayers(tone: MapTone, relief?: { source: string }): Layer[] {
  const c = INKS[tone];
  if (tone === 'photo') return roadLayers(c);
  const area = (id: string, sourceLayer: string, color: string, filter?: maplibregl.FilterSpecification, rest: object = {}): Layer =>
    ({ id: BASE + id, type: 'fill', source: TILES, 'source-layer': sourceLayer, ...(filter ? { filter } : {}), ...rest, paint: { 'fill-color': color, 'fill-antialias': false } }) as Layer;
  const dark = tone === 'dark';
  return [
    { id: `${BASE}land`, type: 'background', paint: { 'background-color': c.land } },
    area('wood', 'landcover', c.wood, any('class', 'wood')),
    area('grass', 'landcover', c.grass, any('class', 'grass')),
    area('sand', 'landcover', c.sand, any('class', 'sand')),
    area('urban', 'landuse', c.urban, any('class', 'residential', 'suburb', 'quarter', 'neighbourhood', 'commercial', 'retail', 'industrial')),
    area('civic', 'landuse', c.civic, any('class', 'school', 'university', 'college', 'hospital', 'kindergarten', 'education'), { minzoom: 12 }),
    ...(relief
      ? ([
          {
            id: `${BASE}elevation`,
            type: 'color-relief',
            source: relief.source,
            paint: {
              'color-relief-color': (dark
                ? ['interpolate', ['linear'], ['elevation'], 0, '#12302f', 150, '#1a3b38', 600, '#2c4c42', 1300, '#4a614c', 2100, '#6f7558', 2900, '#9a9271']
                : ['interpolate', ['linear'], ['elevation'], 0, '#eaf1e3', 150, '#f0f0dc', 600, '#ecdfbf', 1300, '#dfc9a1', 2100, '#cfb28a', 2900, '#bb9c7c']) as unknown as Expression,
              'color-relief-opacity': 0.9,
            },
          },
          {
            id: `${BASE}shade`,
            type: 'hillshade',
            source: relief.source,
            paint: {
              'hillshade-exaggeration': dark ? 0.5 : 0.42,
              'hillshade-shadow-color': dark ? '#020e11' : '#5b6b5f',
              'hillshade-highlight-color': dark ? '#6f8f84' : '#ffffff',
              'hillshade-accent-color': dark ? '#07191d' : '#7d8a74',
            },
          },
        ] as Layer[])
      : []),
    area('water', 'water', c.water, ['!=', ['get', 'brunnel'], 'tunnel'] as unknown as maplibregl.FilterSpecification),
    {
      id: `${BASE}river`,
      type: 'line',
      source: TILES,
      'source-layer': 'waterway',
      minzoom: 8,
      filter: ['!=', ['get', 'brunnel'], 'tunnel'] as unknown as maplibregl.FilterSpecification,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': c.river, 'line-width': zoomed(8, 0.5, 12, 1.1, 16, 4) },
    },
    {
      id: `${BASE}runway`,
      type: 'line',
      source: TILES,
      'source-layer': 'aeroway',
      minzoom: 10.5,
      filter: any('class', 'runway', 'taxiway'),
      paint: { 'line-color': c.casing, 'line-width': zoomed(10.5, 1, 14, 9, 17, 40) },
    },
    {
      id: `${BASE}building`,
      type: 'fill',
      source: TILES,
      'source-layer': 'building',
      minzoom: 13.5,
      paint: { 'fill-color': c.building, 'fill-outline-color': c.buildingEdge, 'fill-opacity': fade(13.5, 0, 14.5, 1) },
    },
    ...roadLayers(c),
    {
      id: `${BASE}border`,
      type: 'line',
      source: TILES,
      'source-layer': 'boundary',
      // On land only: the lines drawn across the sea are not this map's business.
      filter: both(['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]),
      paint: { 'line-color': c.border, 'line-width': 0.8, 'line-dasharray': [4, 2], 'line-opacity': 0.7 },
    },
  ];
}

/** Buildings with their real heights, for the tilted map. */
export function buildingLayer(tone: MapTone): Layer {
  const c = INKS[tone];
  return {
    id: `${BASE}building-3d`,
    type: 'fill-extrusion',
    source: TILES,
    'source-layer': 'building',
    minzoom: 14,
    filter: ['!=', ['get', 'hide_3d'], true] as unknown as maplibregl.FilterSpecification,
    paint: {
      'fill-extrusion-color': c.building3D,
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_height'], 4]] as unknown as Expression,
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_min_height'], 0]] as unknown as Expression,
      'fill-extrusion-opacity': tone === 'photo' ? 0.75 : 0.92,
    },
  };
}

/** The Philippines with its waters: names of places across the border stay off the map. */
const HOME = {
  type: 'Polygon',
  coordinates: [[[116.4, 7.6], [118.1, 7.4], [118.1, 6.1], [119.1, 5.4], [119.1, 4.3], [125.2, 4.6], [125.9, 5.3], [127.6, 5.3], [127.6, 13.2], [123.2, 21.6], [119.2, 21.6], [119.2, 16.2], [116.4, 12.2], [116.4, 7.6]]],
} as const;

/** On its place, or beside it where something else stands there (the circles of the facility layer). */
const ASIDE = { 'text-variable-anchor': ['center', 'bottom', 'top', 'left', 'right'], 'text-radial-offset': 1.2 };

const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name:en'], ['get', 'name']] as unknown as Expression;

/** Names of places, roads and lakes. They lie above shaded areas and below the facilities. */
export function nameLayers(tone: MapTone): Layer[] {
  const c = INKS[tone];
  const halo = { 'text-halo-color': c.halo, 'text-halo-width': c.haloWidth, 'text-halo-blur': 0.4 };
  const place = (id: string, classes: string[], minzoom: number, maxzoom: number, font: string[], color: string, size: Expression, rest: object = {}, rank?: unknown): Layer => ({
    id: BASE + id,
    type: 'symbol',
    source: TILES,
    'source-layer': 'place',
    minzoom,
    maxzoom,
    filter: both(any('class', ...classes), ['within', HOME], ...(rank ? [rank] : [])),
    layout: {
      'text-field': NAME,
      'text-font': font,
      'text-size': size,
      'text-max-width': 8,
      'text-padding': 8,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] as unknown as Expression,
      ...rest,
    },
    paint: { 'text-color': color, ...halo },
  });
  return [
    {
      id: `${BASE}river-name`,
      type: 'symbol',
      source: TILES,
      'source-layer': 'waterway',
      minzoom: 13,
      filter: ['has', 'name'] as unknown as maplibregl.FilterSpecification,
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 400, 'text-field': NAME, 'text-font': ITALIC, 'text-size': 11.5 },
      paint: { 'text-color': c.waterName, ...halo },
    },
    {
      id: `${BASE}water-name`,
      type: 'symbol',
      source: TILES,
      'source-layer': 'water_name',
      minzoom: 8.5,
      filter: both(any('class', 'lake', 'bay'), ['within', HOME]),
      layout: { 'text-field': NAME, 'text-font': ITALIC, 'text-size': zoomed(8, 11, 14, 14), 'text-max-width': 6, 'text-padding': 6 },
      paint: { 'text-color': c.waterName, ...halo },
    },
    {
      id: `${BASE}road-name`,
      type: 'symbol',
      source: TILES,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: ['step', ['zoom'], any('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary'), 14.5, any('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service')] as unknown as maplibregl.FilterSpecification,
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 340, 'text-field': NAME, 'text-font': REGULAR, 'text-size': zoomed(13, 10.5, 17, 13), 'text-rotation-alignment': 'map' },
      paint: { 'text-color': c.roadName, ...halo },
    },
    place('small-name', ['village', 'suburb', 'quarter', 'neighbourhood', 'hamlet', 'borough'], 11.5, 18, REGULAR, c.small, zoomed(11, 10.5, 15, 13)),
    place('town-name', ['town'], 8.2, 16, REGULAR, c.town, zoomed(8, 10.5, 13, 15), ASIDE),
    // From far away only the largest cities.
    place('city-name', ['city'], 4, 16, LABEL_FONT, c.city, zoomed(4, 10.5, 8, 13, 13, 18), { ...ASIDE, 'text-padding': 12 }, ['step', ['zoom'], ['<=', ['get', 'rank'], 5], 5.4, ['<=', ['get', 'rank'], 6], 6.4, ['<=', ['get', 'rank'], 12], 7.6, true]),
  ];
}

/** Sky and horizon haze of the tilted map, and the glow around the globe when zoomed out. */
export function skyFor(tone: MapTone): maplibregl.SkySpecification {
  const c = { light: ['#bcd9dd', '#eef4f1', '#e7efec'], dark: ['#04161a', '#15363d', '#0c262c'], photo: ['#7fb2cf', '#dfeaee', '#c9d8de'] }[tone];
  return {
    'sky-color': c[0],
    'horizon-color': c[1],
    'fog-color': c[2],
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.7,
    'fog-ground-blend': 0.86,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 4.4, 0.5, 5.4, 0],
  } as maplibregl.SkySpecification;
}

/** Where the light on buildings and raised areas comes from. */
export const lightFor = (tone: MapTone): maplibregl.LightSpecification => ({
  anchor: 'viewport',
  position: [1.25, 215, 38],
  color: '#ffffff',
  intensity: tone === 'dark' ? 0.32 : 0.26,
});
