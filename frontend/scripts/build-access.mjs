// Builds src/components/access/guimaras.json: the worked example of the About page (components/access/access-picture.tsx),
// every barangay of one island with its nearest hospital, as the analysis of the API measures it.
//
//   node scripts/build-access.mjs [api]      default: http://localhost:4000/api
//
// The result is committed, so the page needs no API. Run this again after an import that changes the hospitals, the
// boundaries or the census, and then read the texts of features/public/about-story.tsx again: the numbers in them come from
// this file, the sentences around them do not. Sources: the published datasets of the running GeoBayan API.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp'; // installed with Next.js
import { contours, linePath, simplifyRing } from './lib/lines.mjs';

const AREA = '06079'; // Guimaras, an island between two others
const AROUND = ['06030', '06045']; // Iloilo and Negros Occidental: their land is in the picture, and their people count
const SERVICE = 'hospital';
const api = `${process.argv[2] ?? 'http://localhost:4000/api'}/public`;
const OUT = new URL('../src/components/access/guimaras.json', import.meta.url);

const UNIT = 10; // metres in one unit of the drawing
const FRAME = { west: -65, east: 45, north: -35, south: 35 }; // kilometres around the middle of the island
const GRID = 20; // pixels per kilometre, to trace the land around it

const get = async (path) => {
  const res = await fetch(api + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};
const barangaysOf = async (code) => (await get(`/boundaries/geojson?level=barangay&parent=${code}`)).features;
const cityNames = async (code) => new Map((await get(`/boundaries/children?parent=${code}`)).data.map((c) => [c.psgcCode, c.name.replace(/ \(Capital\)$/, '')]));

// WGS 84: metres in one degree at a latitude, east and north. Over the few kilometres here, this is the distance on the
// ellipsoid to within a metre.
const perDegree = (lat) => {
  const e2 = (1 / 298.257223563) * (2 - 1 / 298.257223563);
  const n = 6378137 / Math.sqrt(1 - e2 * Math.sin((lat * Math.PI) / 180) ** 2);
  return [(Math.PI / 180) * n * Math.cos((lat * Math.PI) / 180), ((Math.PI / 180) * n * (1 - e2)) / (1 - e2 * Math.sin((lat * Math.PI) / 180) ** 2)];
};
const metres = (a, b) => {
  const [kx, ky] = perDegree((a[1] + b[1]) / 2);
  return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky);
};

const [area, own, names, types, ...around] = await Promise.all([
  get(`/boundaries/${AREA}`).then((r) => r.data),
  barangaysOf(AREA),
  cityNames(AREA),
  get('/categories').then((r) => r.data),
  ...AROUND.map(barangaysOf),
]);
const radiusM = types.find((t) => t.code === SERVICE).serviceRadiusM;
const [west, south, east, north] = area.bbox;
const middle = [(west + east) / 2, (south + north) / 2];
const [kx, ky] = perDegree(middle[1]);
/** Units east and south of the middle of the island. */
const place = ([lon, lat]) => [((lon - middle[0]) * kx) / UNIT, ((middle[1] - lat) * ky) / UNIT];
const rings = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat();

// The nearest hospital of every barangay, straight from the API: the same point and the same measure as the analysis.
const hospitals = [];
const barangays = [];
for (const f of own) {
  const p = f.properties;
  const near = (await get(`/nearest?lng=${p.point[0]}&lat=${p.point[1]}&category=${SERVICE}&limit=5`)).data[0];
  let to = hospitals.findIndex((h) => h.id === near.id);
  if (to < 0) to = hospitals.push({ id: near.id, name: near.name, city: near.municipalityName.replace(/ \(Capital\)$/, ''), at: [near.lon, near.lat] }) - 1;
  barangays.push({ name: p.name, city: names.get(p.parent_psgc), people: p.population, point: p.point, m: Math.round(near.distanceM), to, rings: rings(f.geometry) });
}
// Everyone within the service radius of a hospital shares it, also people who live on the islands next to this one.
const everyone = [own, ...around].flat().map((f) => f.properties).filter((p) => p.point && p.population);
for (const h of hospitals) h.people = everyone.reduce((sum, p) => sum + (metres(p.point, h.at) <= radiusM ? p.population : 0), 0);

// The land around the island, traced from a picture of all its barangays together.
const w = (FRAME.east - FRAME.west) * GRID;
const h = (FRAME.south - FRAME.north) * GRID;
const toGrid = (point) => place(point).map((v, i) => ((v * UNIT) / 1000 - (i ? FRAME.north : FRAME.west)) * GRID);
let d = '';
for (const f of around.flat()) {
  for (const ring of rings(f.geometry)) {
    const line = ring.map(toGrid);
    if (line.every(([x]) => x < 0 || x > w) || line.every(([, y]) => y < 0 || y > h)) continue;
    d += `M${line.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
  }
}
// The stroke closes the hairlines between neighbours; the black rim closes the shapes that run out of the frame.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#000"/><path d="${d}" fill="#fff" stroke="#fff" stroke-width="0.8"/><rect width="100%" height="100%" fill="none" stroke="#000" stroke-width="4"/></svg>`;
const drawn = await sharp(Buffer.from(svg), { unlimited: true, limitInputPixels: false }).grayscale().raw().toBuffer();
const size = (line) => Math.abs(line.reduce((sum, [x, y], i) => sum + x * line[(i + 1) % line.length][1] - line[(i + 1) % line.length][0] * y, 0)) / 2;
const land = contours(drawn, w, h, 128)
  .map(({ line }) => line)
  .filter((line) => size(line) > 0.06 * GRID * GRID)
  .map((line) => simplifyRing([...line, line[0]], 0.7).map(([x, y]) => [(x / GRID + FRAME.west) * (1000 / UNIT), (y / GRID + FRAME.north) * (1000 / UNIT)]));

const path = (lines) => lines.map((line) => `${linePath(line, 0)}z`).join('');
const spot = (point) => place(point).map(Math.round);
const data = {
  code: AREA,
  name: area.name,
  asOf: new Date().toISOString().slice(0, 10),
  censusYear: area.censusYear,
  radiusM,
  unitM: UNIT,
  /** Half the width and height of the island, in units. */
  half: place([east, south]).map(Math.round),
  hospitals: hospitals.map(({ name, city, at, people }) => ({ name, city, x: spot(at)[0], y: spot(at)[1], people })),
  barangays: barangays.map((b) => ({ name: b.name, city: b.city, people: b.people, x: spot(b.point)[0], y: spot(b.point)[1], m: b.m, to: b.to, shape: path(b.rings.map((ring) => simplifyRing(ring.map(place), 1.5))) })),
  land: path(land),
};
mkdirSync(new URL('.', OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(data)}\n`);

const within = barangays.filter((b) => b.m <= radiusM);
const people = (list) => list.reduce((sum, b) => sum + (b.people ?? 0), 0);
console.log(`src/components/access/guimaras.json: ${(JSON.stringify(data).length / 1024).toFixed(1)} KB, the land around it ${(data.land.length / 1024).toFixed(1)} KB in ${land.length} pieces`);
console.log(`${area.name}: ${within.length} of ${barangays.length} barangays within ${radiusM / 1000} km, ${((100 * people(within)) / people(barangays)).toFixed(1)}% of ${people(barangays)} people`);
hospitals.forEach((x, i) => console.log(`  ${x.name}, ${x.city}: nearest for ${barangays.filter((b) => b.to === i).length}, ${x.people} people within reach`));
