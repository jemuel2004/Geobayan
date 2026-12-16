import type * as maplibregl from 'maplibre-gl';

export type BBox = [number, number, number, number];
/** What the camera should show: a box, or the outermost points of a shape, which fit a slanted country much closer. */
export type Land = BBox | [number, number][];

/** The outermost places of the Philippines: Batanes, both sides of Luzon, Samar, Siargao, Davao, Tawi-Tawi, Palawan. */
const PHILIPPINES: [number, number][] = [
  [121.9, 21.1],
  [120.5, 18.6],
  [122.4, 18.5],
  [119.75, 16.2],
  [116.9, 7.9],
  [119.3, 4.55],
  [125.5, 5.3],
  [126.65, 7.3],
  [126.2, 9.9],
  [125.9, 12.4],
  [124.45, 14.1],
];

function pointsOf(land: Land): [number, number][] {
  if (typeof land[0] !== 'number') return land as [number, number][];
  const [west, south, east, north] = land as BBox;
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ];
}

/** Camera flights: speed in screenfuls per second along the arc, so short hops are quick and long ones calm. */
export const FLIGHT = { speed: 1.8, curve: 1.42 } as const;

const mercator = (lon: number, lat: number): [number, number] => [(lon + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2];
const unmercator = (x: number, y: number): [number, number] => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];

type Sides = { top: number; right: number; bottom: number; left: number };

/**
 * Center and zoom at which all of the land is in view on a tilted map. The library's own fitBounds reckons with a
 * flat one: the near edge would stick out on the sides and the far one leave the top of the map empty.
 */
function tiltedCamera(map: maplibregl.Map, land: Land, pitch: number, bearing: number, margin: Sides, maxZoom: number): { center: [number, number]; zoom: number } {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const own = map.getPadding();
  const room = {
    x: Math.max(40, width - (own.left ?? 0) - (own.right ?? 0) - margin.left - margin.right),
    y: Math.max(40, height - (own.top ?? 0) - (own.bottom ?? 0) - margin.top - margin.bottom),
  };
  const middle = [(margin.left - margin.right) / 2, (margin.top - margin.bottom) / 2] as const;
  const points = pointsOf(land).map(([lon, lat]) => mercator(lon, lat));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const start = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] as const;
  const p = (pitch * Math.PI) / 180;
  const b = (-bearing * Math.PI) / 180;
  const eye = height * 1.5; // the camera's distance to the middle of the map, in pixels

  const at = (zoom: number) => {
    const scale = 512 * 2 ** zoom;
    let [cx, cy] = start;
    let box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    let off = Infinity;
    for (let i = 0; i < 10; i += 1) {
      box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const [x, y] of points) {
        const [dx, dy] = [(x - cx) * scale, (y - cy) * scale];
        const across = dx * Math.cos(b) - dy * Math.sin(b);
        const down = dx * Math.sin(b) + dy * Math.cos(b);
        const near = eye / Math.max(eye * 0.1, eye - down * Math.sin(p));
        box = {
          x0: Math.min(box.x0, across * near),
          x1: Math.max(box.x1, across * near),
          y0: Math.min(box.y0, down * Math.cos(p) * near),
          y1: Math.max(box.y1, down * Math.cos(p) * near),
        };
      }
      const right = (box.x0 + box.x1) / 2 - middle[0];
      const down = ((box.y0 + box.y1) / 2 - middle[1]) / Math.cos(p);
      off = Math.hypot(right, down);
      cx += (right * Math.cos(b) + down * Math.sin(b)) / scale;
      cy += (-right * Math.sin(b) + down * Math.cos(b)) / scale;
    }
    // Much too close the steps never settle on a middle: the land is then partly behind the viewer.
    return { cx, cy, fits: off < 4 && box.x1 - box.x0 <= room.x && box.y1 - box.y0 <= room.y };
  };

  let low = 0;
  let high = maxZoom;
  if (!at(high).fits) {
    for (let i = 0; i < 18; i += 1) {
      const zoom = (low + high) / 2;
      if (at(zoom).fits) low = zoom;
      else high = zoom;
    }
  } else low = high;
  const { cx, cy } = at(low);
  return { center: unmercator(cx, cy), zoom: low };
}

/** The zoom at which the land just fits the flat map. */
export const zoomToFit = (map: maplibregl.Map, land: Land): number => tiltedCamera(map, land, 0, 0, { top: 0, right: 0, bottom: 0, left: 0 }, 22).zoom;

/** Moves the camera so that all of the land is in view, however the map is tilted and turned. */
export function showLand(
  map: maplibregl.Map,
  land: Land,
  {
    margin = 48,
    above = 0,
    maxZoom = 15,
    pitch = map.getPitch(),
    bearing = map.getBearing(),
    jump = false,
  }: { margin?: number; /** Free space above the land. */ above?: number; maxZoom?: number; pitch?: number; bearing?: number; jump?: boolean } = {},
): void {
  // A wide margin would leave nothing of a small map.
  const { clientWidth, clientHeight } = map.getContainer();
  const m = Math.min(margin, clientWidth * 0.08, clientHeight * 0.08);
  // Raised areas stand out over the far edge.
  const lift = Math.max(above, pitch > 8 ? Math.min(40, clientHeight * 0.06) : 0);
  const camera = { ...tiltedCamera(map, land, pitch, bearing, { top: m + lift, right: m, bottom: m, left: m }, maxZoom), pitch, bearing };
  if (jump) map.jumpTo(camera);
  else map.flyTo({ ...camera, ...FLIGHT });
}

/**
 * The land a starting view (Settings > Map: center and zoom) is meant to show, as seen on a usual desktop map. Fitting
 * it into the map at hand shows the same land on a phone. A view of the whole country means the country itself, whose
 * outline fills the map better than the box around it.
 */
export function landOf(center: [number, number], zoom: number): Land {
  const scale = 512 * 2 ** zoom;
  const [x, y] = mercator(...center);
  const [w, h] = [620 / scale, 780 / scale];
  const [west, north] = unmercator(x - w / 2, y - h / 2);
  const [east, south] = unmercator(x + w / 2, y + h / 2);
  const seen = PHILIPPINES.filter(([lon, lat]) => lon > west && lon < east && lat > south && lat < north);
  return seen.length >= PHILIPPINES.length - 2 ? PHILIPPINES : [west, south, east, north];
}

export function bboxOf(fc: { features: { geometry: { coordinates: unknown } | null }[] }): BBox | null {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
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

/** Great-circle length of a bbox diagonal, in meters. */
export function diagonalMeters([minX, minY, maxX, maxY]: BBox): number {
  const rad = Math.PI / 180;
  const dLat = (maxY - minY) * rad;
  const dLon = (maxX - minX) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(minY * rad) * Math.cos(maxY * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}
