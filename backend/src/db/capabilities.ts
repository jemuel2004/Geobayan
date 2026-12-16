import { pool } from './pool.js';

/**
 * Database features detected at startup. PostGIS writes vector tiles itself
 * when it was compiled with protobuf-c (true for the official postgis/postgis
 * images and most managed providers); else the API does (utils/vector-tile.ts).
 */
export const capabilities = {
  postgisVersion: null as string | null,
  vectorTiles: false,
};

export async function detectCapabilities(): Promise<typeof capabilities> {
  try {
    const r = await pool.query<{ v: string }>('SELECT postgis_lib_version() AS v');
    capabilities.postgisVersion = r.rows[0]?.v ?? null;
  } catch {
    capabilities.postgisVersion = null;
  }
  try {
    await pool.query(
      `SELECT ST_AsMVT(q, 'probe') FROM (
         SELECT ST_AsMVTGeom('SRID=3857;POINT(0 0)'::geometry, ST_TileEnvelope(0, 0, 0)) AS geom
       ) q`,
    );
    capabilities.vectorTiles = true;
  } catch {
    capabilities.vectorTiles = false;
  }
  return capabilities;
}
