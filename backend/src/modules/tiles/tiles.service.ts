import { capabilities } from '../../db/capabilities.js';
import { query, queryOne } from '../../db/pool.js';
import { cached } from '../../utils/cache.js';
import { encodePointTile, type TilePoint } from '../../utils/vector-tile.js';
import { ancestorColumn, AVAILABLE_STATUS_SQL, PUBLIC_FACILITY_FILTER, resolveArea } from '../boundaries/boundaries.service.js';

/** Below this zoom facilities are aggregated into grid clusters to keep tiles small. */
export const CLUSTER_BELOW_ZOOM = 11;
/** Clusters per side of a tile (512px on the map): far enough apart to keep every count readable. */
const CLUSTER_CELLS = 8;
const WEB_MERCATOR_WIDTH = 40075016.68557849;
/** Positions inside a tile run from 0 to this. */
const EXTENT = 4096;

export interface TileQuery {
  zoom: number;
  x: number;
  y: number;
  categories?: string[];
  /** Single facilities at every zoom; only with a category filter, so that tiles stay small. */
  points: boolean;
  /** Only the facilities of this area (PSGC code of any level). */
  area?: string;
  publicOnly: boolean;
}

/**
 * Facilities as a Mapbox Vector Tile:
 *  - layer "facilities": single points (from CLUSTER_BELOW_ZOOM on)
 *  - layer "clusters":   grid aggregates with a "count" of the facilities in service, as in the totals of the areas
 * PostGIS writes the tile itself where it can; else the same rows are written here.
 */
export async function facilityTile(q: TileQuery): Promise<Buffer> {
  const params: unknown[] = [q.zoom, q.x, q.y];
  const where = ['f.geom && bounds.env4326'];
  if (q.categories?.length) {
    params.push(q.categories);
    where.push(`f.category_code = ANY($${params.length}::text[])`);
  }
  if (q.area) {
    const code = q.area;
    const area = await cached(`area-level:${code}`, 10 * 60_000, () => resolveArea(code));
    params.push(area.psgcCode);
    where.push(`f.${ancestorColumn(area.level)} = $${params.length}`);
  }
  const visible = q.publicOnly ? PUBLIC_FACILITY_FILTER : '';

  const native = capabilities.vectorTiles;
  const position = (geom: string) =>
    native
      ? `ST_AsMVTGeom(${geom}, bounds.env, ${EXTENT}, 64, true) AS geom`
      : `round((ST_X(${geom}) - ST_XMin(bounds.env)) / (ST_XMax(bounds.env) - ST_XMin(bounds.env)) * ${EXTENT})::int AS x,
         round((ST_YMax(bounds.env) - ST_Y(${geom})) / (ST_YMax(bounds.env) - ST_YMin(bounds.env)) * ${EXTENT})::int AS y`;
  const bounds = 'bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS env, ST_Transform(ST_TileEnvelope($1, $2, $3), 4326) AS env4326)';

  const single = q.zoom >= CLUSTER_BELOW_ZOOM || (q.points && Boolean(q.categories?.length));
  const layer = single ? 'facilities' : 'clusters';
  let rows: string;
  if (single) {
    rows = `
      WITH ${bounds},
      found AS (
        SELECT ${position('ST_Transform(f.geom, 3857)')},
               f.id, f.name, f.category_code AS category, c.group_code AS "group", f.status, f.is_verified AS verified
          FROM facilities f
          JOIN facility_categories c ON c.code = f.category_code
          CROSS JOIN bounds
         WHERE ${where.join(' AND ')} ${visible}
      )`;
  } else {
    // Cell edges align with tile edges at every zoom.
    params.push(WEB_MERCATOR_WIDTH / 2 ** q.zoom / CLUSTER_CELLS);
    rows = `
      WITH ${bounds},
      pts AS (
        SELECT ST_Transform(f.geom, 3857) AS g, c.group_code
          FROM facilities f
          JOIN facility_categories c ON c.code = f.category_code
          CROSS JOIN bounds
         WHERE ${where.join(' AND ')} AND ${AVAILABLE_STATUS_SQL} ${visible}
      ),
      clusters AS (
        SELECT ST_Centroid(ST_Collect(pts.g)) AS g, count(*)::int AS count, mode() WITHIN GROUP (ORDER BY pts.group_code) AS "group"
          FROM pts
         GROUP BY ST_SnapToGrid(pts.g, $${params.length}::float8)
      ),
      found AS (SELECT ${position('clusters.g')}, clusters.count, clusters."group" FROM clusters CROSS JOIN bounds)`;
  }

  if (native) {
    const idColumn = single ? `, 'id'` : '';
    const row = await queryOne<{ tile: Buffer | null }>(`${rows} SELECT ST_AsMVT(found.*, '${layer}', ${EXTENT}, 'geom'${idColumn}) AS tile FROM found`, params);
    return row?.tile ?? Buffer.alloc(0);
  }
  const result = await query<TilePoint['properties'] & { x: number; y: number; id?: number }>(`${rows} SELECT * FROM found`, params);
  return encodePointTile(
    layer,
    result.rows.map(({ x, y, id, ...properties }) => ({ id, x, y, properties })),
    EXTENT,
  );
}
