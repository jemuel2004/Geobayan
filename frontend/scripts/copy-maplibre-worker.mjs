// MapLibre GL 6 loads its rendering worker from a separate file. Bundlers do
// not emit it, so we copy it into /public and point maplibre at it
// (see src/components/map/map-view.tsx -> setWorkerUrl).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const src = new URL('../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url);
const publicDir = new URL('../public/', import.meta.url);
const dest = new URL('maplibre-gl-worker.mjs', publicDir);

if (!existsSync(src)) {
  console.warn('[copy-maplibre-worker] maplibre-gl is not installed yet - skipping');
  process.exit(0);
}
mkdirSync(publicDir, { recursive: true });
copyFileSync(src, dest);
console.log('[copy-maplibre-worker] public/maplibre-gl-worker.mjs updated');
