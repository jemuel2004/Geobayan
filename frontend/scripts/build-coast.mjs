// Builds src/components/decor/coast.json: a real stretch of coast, laid on its side, for the edge between the sea and the
// page at the top of the public pages (components/decor/coast-edge.tsx).
//
//   node scripts/build-coast.mjs [api]      default: http://localhost:4000/api
//
// The result is committed; run this again only to show another coast. Source: the municipality boundaries of the running
// GeoBayan API (PSA/NAMRIA via OCHA). Nothing is stretched: one unit is the same distance in both directions.
import { writeFileSync } from 'node:fs';
import sharp from 'sharp'; // installed with Next.js
import { distances } from './lib/distances.mjs';
import { contours, linePath, simplify } from './lib/lines.mjs';

// From one point of the coast to another, with the sea on the left hand. Here: the Ilocos coast, south to north.
const FROM = [120.36, 16.21];
const TO = [120.6, 18.5];
const REGIONS = ['01', '14', '03', '02'];
const api = process.argv[2] ?? 'http://localhost:4000/api';
const OUT = new URL('../src/components/decor/coast.json', import.meta.url);

const WIDTH = 1440; // units of the drawing, about one pixel each on a laptop
const DEPTHS = [9, 21, 37, 58]; // the lines in the water: units from the coast
const GRID = 2; // grid pixels per unit
const FRAME = 260; // how far the grid reaches to each side of the line, in units
const PAST = 60; // and past both ends, so that the lines run on to the edge
const KM_PER_DEG = 110.6;

const K = Math.cos((((FROM[1] + TO[1]) / 2) * Math.PI) / 180);
const km = ([lon, lat]) => [(lon - FROM[0]) * K * KM_PER_DEG, (lat - FROM[1]) * KM_PER_DEG];
const [ex, ey] = km(TO);
const length = Math.hypot(ex, ey);
const perKm = WIDTH / length;
/** Along the line and, downwards, inland. */
const place = (p) => {
  const [x, y] = km(p);
  return [((x * ex + y * ey) / length) * perKm, ((x * ey - y * ex) / length) * perKm];
};

const w = (WIDTH + 2 * PAST) * GRID;
const h = 2 * FRAME * GRID;
let d = '';
for (const region of REGIONS) {
  const res = await fetch(`${api}/public/boundaries/geojson?level=municipality&parent=${region}`);
  if (!res.ok) throw new Error(`boundaries of region ${region}: ${res.status}`);
  for (const f of (await res.json()).features) {
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const [ring] of polygons) {
      const points = ring.map(place).map(([x, y]) => [(x + PAST) * GRID, (y + FRAME) * GRID]);
      if (points.every(([x]) => x < 0 || x > w) || points.every(([, y]) => y < 0 || y > h)) continue;
      d += `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
    }
  }
}
// The stroke closes the hairlines between neighbours.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#000"/><path d="${d}" fill="#fff" stroke="#fff" stroke-width="1.5"/></svg>`;
const drawn = await sharp(Buffer.from(svg), { unlimited: true, limitInputPixels: false }).grayscale().raw().toBuffer();

// The main land is what hangs together with the bottom edge; water that it encloses (lakes, gaps) is filled.
const mask = new Uint8Array(w * h);
const flood = (seeds, open, value) => {
  const stack = [...seeds];
  while (stack.length) {
    const i = stack.pop();
    if (mask[i] === value || !open(i)) continue;
    mask[i] = value;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
};
const row = (y) => Array.from({ length: w }, (_, x) => y * w + x);
flood(row(h - 1), (i) => drawn[i] >= 128, 1); // 1 = land
flood(row(0), (i) => mask[i] !== 1, 2); // 2 = open sea; what is left (0) lies inside the land

const toLand = distances(mask, w, h, (v) => v !== 2);
const toSea = distances(mask, w, h, (v) => v === 2);
const field = new Float64Array(w * h); // units from the coast, positive at sea
for (let i = 0; i < field.length; i += 1) field[i] = (mask[i] === 2 ? Math.sqrt(toLand[i]) - 0.5 : 0.5 - Math.sqrt(toSea[i])) / GRID;

/** Softens a field by averaging over a square, twice. */
function soften(source, radius) {
  let from = source;
  for (let round = 0; round < 2; round += 1) {
    const across = new Float64Array(w * h);
    const both = new Float64Array(w * h);
    const size = 2 * radius + 1;
    for (let y = 0; y < h; y += 1) {
      let sum = 0;
      for (let x = -radius; x <= radius; x += 1) sum += from[y * w + Math.max(0, x)];
      for (let x = 0; x < w; x += 1) {
        across[y * w + x] = sum / size;
        sum += from[y * w + Math.min(w - 1, x + radius + 1)] - from[y * w + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let y = -radius; y <= radius; y += 1) sum += across[Math.max(0, y) * w + x];
      for (let y = 0; y < h; y += 1) {
        both[y * w + x] = sum / size;
        sum += across[Math.min(h - 1, y + radius + 1) * w + x] - across[Math.max(0, y - radius) * w + x];
      }
    }
    from = both;
  }
  return from;
}

/** The longest line along which the field has this value, in units, from left to right. */
function contour(values, level) {
  let best = [];
  for (const { line, ring } of contours(values, w, h, level)) if (!ring && line.length > best.length) best = line;
  best = best.map(([x, y]) => [x / GRID - PAST, y / GRID]);
  return best[0][0] <= best.at(-1)[0] ? best : best.reverse();
}

const coast = simplify(contour(field, 0), 0.4);
const waters = DEPTHS.map((depth) => simplify(contour(soften(field, Math.round(depth * 0.16 * GRID)), depth), 0.25));
const inView = coast.filter(([x]) => x >= 0 && x <= WIDTH).map(([, y]) => y);
const top = Math.min(...inView) - DEPTHS.at(-1) - 6;
const bottom = Math.max(...inView) + 10;
const path = (line) => linePath(line.map(([x, y]) => [x, y - top]));
const data = { width: WIDTH, height: Math.ceil(bottom - top), km: Math.round(length), coast: path(coast), waters: waters.map(path) };
writeFileSync(OUT, `${JSON.stringify(data)}\n`);
console.log(
  `src/components/decor/coast.json: ${data.width} x ${data.height} units, ${data.km} km, ${(JSON.stringify(data).length / 1024).toFixed(1)} KB (coast ${coast.length} points, waters ${waters.map((l) => l.length).join(', ')})`,
);
