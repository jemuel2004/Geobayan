// Builds src/components/relief/philippines.webp, the ground of the 3D model in that folder: one small grayscale image
// holding the real coastline and the real mountains.
//
//   node scripts/build-relief.mjs [boundaries]      default: http://localhost:4000/api/public/boundaries/geojson?level=region
//
// The result is committed; run this again only when the boundaries or the frame (extent.json) change. Sources:
//   coastline   administrative boundaries of the running GeoBayan API (PSA/NAMRIA via OCHA)
//   elevation   AWS Open Data terrain tiles (Terrarium encoding, https://registry.opendata.aws/terrain-tiles/)
//
// One channel carries both, continuous across the coast so that lossy compression cannot fray the shoreline:
//   0 .. COAST        sea: distance to the nearest coast (COAST = at the shore, 0 = SEA_KM or farther)
//   COAST .. 1        land: a short rise inland, then elevation (more steps for low ground)
// The shader reads the coastline as the line where the value equals COAST, so it stays sharp at any size.
//
// It also writes land-tiles.json next to it: which tiles of the image contain land (one bit each, west to
// east, north to south), so that the model only draws those and not nine tenths of empty sea.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp'; // installed with Next.js
import { distances } from './lib/distances.mjs';

const extent = JSON.parse(readFileSync(new URL('../src/components/relief/extent.json', import.meta.url), 'utf8'));
const { west, east, south, north, coast: COAST, shore: SHORE, seaKm: SEA_KM, topM: TOP_M, gamma: GAMMA } = extent;
const source = process.argv[2] ?? 'http://localhost:4000/api/public/boundaries/geojson?level=region';
const OUT = new URL('../src/components/relief/philippines.webp', import.meta.url);
const TILES_OUT = new URL('../src/components/relief/land-tiles.json', import.meta.url);
const COLUMNS = 72;
const ROWS = 96;

const HEIGHT = 1536;
const SS = 3; // the coastline is measured on a grid this many times finer
const SHORE_KM = 5;
const KM_PER_DEG = 110.6;
const K = Math.cos((((south + north) / 2) * Math.PI) / 180);
const perDeg = HEIGHT / (north - south);
const WIDTH = Math.round((east - west) * K * perDeg);
const kmPerPx = KM_PER_DEG / perDeg;

// ---------------------------------------------------------------- coastline
const fc = source.startsWith('http') ? await (await fetch(source)).json() : JSON.parse(readFileSync(source, 'utf8'));
const X = (lon) => (lon - west) * K * perDeg * SS;
const Y = (lat) => (north - lat) * perDeg * SS;
let path = '';
let dots = '';
for (const f of fc.features) {
  const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const rings of polygons) {
    for (const ring of rings) path += `M${ring.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('L')}Z`;
    // The Kalayaan islands are smaller than a pixel: each is drawn as a dot so that none is left out.
    const [x, y] = rings[0][0];
    if (x < 116.5) dots += `<circle cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="${(1.15 * SS).toFixed(1)}"/>`;
  }
}
const w = WIDTH * SS;
const h = HEIGHT * SS;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#000"/><g fill="#fff"><path fill-rule="evenodd" d="${path}"/>${dots}</g></svg>`;
const mask = await sharp(Buffer.from(svg), { limitInputPixels: false, unlimited: true }).grayscale().raw().toBuffer();

const toLand = distances(mask, w, h, (v) => v >= 128); // in pixels of the fine grid
const toSea = distances(mask, w, h, (v) => v < 128);

// ---------------------------------------------------------------- elevation
const Z = 7;
const N = 2 ** Z;
const tx = (lon) => ((lon + 180) / 360) * N;
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
const x0 = Math.floor(tx(west));
const x1 = Math.floor(tx(east));
const y0 = Math.floor(ty(north));
const y1 = Math.floor(ty(south));
const mw = (x1 - x0 + 1) * 256;
const mh = (y1 - y0 + 1) * 256;
const mosaic = new Float32Array(mw * mh);
await Promise.all(
  Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, async (_, i) => {
    const x = x0 + (i % (x1 - x0 + 1));
    const y = y0 + Math.floor(i / (x1 - x0 + 1));
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`);
    if (!res.ok) throw new Error(`elevation tile ${Z}/${x}/${y}: ${res.status}`);
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let r = 0; r < 256; r += 1) {
      for (let c = 0; c < 256; c += 1) {
        const p = (r * 256 + c) * info.channels;
        mosaic[((y - y0) * 256 + r) * mw + (x - x0) * 256 + c] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
      }
    }
  }),
);
function elevation(lon, lat) {
  const fx = Math.max(0, Math.min(mw - 1.001, (tx(lon) - x0) * 256 - 0.5));
  const fy = Math.max(0, Math.min(mh - 1.001, (ty(lat) - y0) * 256 - 0.5));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const a = fx - i;
  const b = fy - j;
  const at = (dx, dy) => mosaic[(j + dy) * mw + i + dx];
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}

// ---------------------------------------------------------------- one channel
const out = Buffer.alloc(WIDTH * HEIGHT);
let highest = 0;
for (let y = 0; y < HEIGHT; y += 1) {
  for (let x = 0; x < WIDTH; x += 1) {
    // Signed distance to the coast, averaged over the fine pixels of this one (km, positive inland).
    let d = 0;
    for (let j = 0; j < SS; j += 1) {
      for (let i = 0; i < SS; i += 1) {
        const p = (y * SS + j) * w + x * SS + i;
        d += mask[p] >= 128 ? Math.sqrt(toSea[p]) - 0.5 : 0.5 - Math.sqrt(toLand[p]);
      }
    }
    d = (d / (SS * SS * SS)) * kmPerPx;
    let v;
    if (d <= 0) v = COAST * (1 - Math.min(1, -d / SEA_KM));
    else {
      const m = Math.max(0, elevation(west + (x + 0.5) / (K * perDeg), north - (y + 0.5) / perDeg));
      highest = Math.max(highest, m);
      v = COAST + SHORE * Math.min(1, d / SHORE_KM) + (1 - COAST - SHORE) * Math.min(1, m / TOP_M) ** GAMMA;
    }
    out[y * WIDTH + x] = Math.round(Math.max(0, Math.min(1, v)) * 255);
  }
}

// Two pixels of margin around each tile: the model reads softened copies of the image near the coast.
const bits = Buffer.alloc(Math.ceil((COLUMNS * ROWS) / 8));
let landTiles = 0;
for (let r = 0; r < ROWS; r += 1) {
  for (let c = 0; c < COLUMNS; c += 1) {
    let land = false;
    for (let y = Math.max(0, Math.floor((r * HEIGHT) / ROWS) - 2); y < Math.min(HEIGHT, Math.ceil(((r + 1) * HEIGHT) / ROWS) + 2) && !land; y += 1) {
      for (let x = Math.max(0, Math.floor((c * WIDTH) / COLUMNS) - 2); x < Math.min(WIDTH, Math.ceil(((c + 1) * WIDTH) / COLUMNS) + 2) && !land; x += 1) {
        land = out[y * WIDTH + x] >= Math.round(COAST * 255) - 2;
      }
    }
    if (!land) continue;
    landTiles += 1;
    bits[(r * COLUMNS + c) >> 3] |= 1 << ((r * COLUMNS + c) & 7);
  }
}
writeFileSync(TILES_OUT, `${JSON.stringify({ columns: COLUMNS, rows: ROWS, bits: bits.toString('base64') })}\n`);

const webp = await sharp(out, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } }).webp({ quality: 84, effort: 6, smartSubsample: true }).toBuffer();
writeFileSync(OUT, webp);
console.log(`src/components/relief/philippines.webp: ${WIDTH} x ${HEIGHT}, ${(webp.length / 1024).toFixed(0)} KB, ${kmPerPx.toFixed(2)} km per pixel, highest ground ${Math.round(highest)} m`);
console.log(`src/components/relief/land-tiles.json: ${landTiles} of ${COLUMNS * ROWS} tiles contain land`);
