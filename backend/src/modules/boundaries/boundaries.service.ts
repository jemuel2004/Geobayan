import { query, queryOne } from '../../db/pool.js';
import { badRequest, notFound } from '../../utils/http-error.js';

export const LEVELS = ['region', 'province', 'municipality', 'barangay'] as const;
export type Level = (typeof LEVELS)[number];

export interface AreaRef {
  psgcCode: string;
  name: string;
  level: Level;
  parentPsgc: string | null;
  regionPsgc: string | null;
  provincePsgc: string | null;
  municipalityPsgc: string | null;
}

/** Column holding an ancestor code of the given level (same name on boundaries and facilities). */
export function ancestorColumn(level: Level): 'region_psgc' | 'province_psgc' | 'municipality_psgc' | 'barangay_psgc' {
  switch (level) {
    case 'region':
      return 'region_psgc';
    case 'province':
      return 'province_psgc';
    case 'municipality':
      return 'municipality_psgc';
    case 'barangay':
      return 'barangay_psgc';
  }
}

/** Column on admin_boundaries that filters rows to those inside an area of `level`. */
export function boundaryScopeColumn(level: Level): string {
  return level === 'barangay' ? 'psgc_code' : ancestorColumn(level);
}

/** SQL fragment restricting facilities (alias f) to published datasets. */
export const PUBLIC_FACILITY_FILTER =
  'AND EXISTS (SELECT 1 FROM datasets d WHERE d.id = f.dataset_id AND d.is_published)';

/** Facility statuses counted as available service points in analyses. */
export const AVAILABLE_STATUS_SQL = `f.status IN ('operational', 'unknown')`;

const SIMPLIFY_TOLERANCE: Record<Level, number> = {
  region: 0.005,
  province: 0.002,
  municipality: 0.0008,
  barangay: 0.0002,
};

export async function resolveArea(psgc: string): Promise<AreaRef> {
  const row = await queryOne<AreaRef>(
    `SELECT psgc_code AS "psgcCode", name, level, parent_psgc AS "parentPsgc", region_psgc AS "regionPsgc",
            province_psgc AS "provincePsgc", municipality_psgc AS "municipalityPsgc"
       FROM admin_boundaries WHERE psgc_code = $1`,
    [psgc],
  );
  if (!row) throw notFound(`Area ${psgc} was not found. Load administrative boundaries first.`);
  return row;
}

export async function listAreas(level: Level, parent?: string) {
  const params: unknown[] = [level];
  let filter = '';
  if (parent) {
    const p = await resolveArea(parent);
    params.push(p.psgcCode);
    filter = `AND b.${boundaryScopeColumn(p.level)} = $2`;
  }
  const r = await query(
    `SELECT b.psgc_code AS "psgcCode", b.name, b.level, b.geo_type AS "geoType", b.parent_psgc AS "parentPsgc"
       FROM admin_boundaries b
      WHERE b.level = $1 ${filter}
      ORDER BY b.name
      LIMIT 5000`,
    params,
  );
  return r.rows;
}

/**
 * Direct children of an area (by parent_psgc), or the regions when no parent
 * is given. Handles cities attached directly to a region (no province), e.g.
 * NCR cities and highly urbanized cities.
 */
export async function listChildren(parent?: string) {
  const r = parent
    ? await query(
        `SELECT psgc_code AS "psgcCode", name, level, geo_type AS "geoType"
           FROM admin_boundaries WHERE parent_psgc = $1
          ORDER BY CASE level WHEN 'province' THEN 1 WHEN 'municipality' THEN 2 ELSE 3 END, name
          LIMIT 5000`,
        [parent],
      )
    : await query(
        `SELECT psgc_code AS "psgcCode", name, level, geo_type AS "geoType"
           FROM admin_boundaries WHERE level = 'region' ORDER BY psgc_code`,
      );
  return r.rows;
}

export async function searchAreas(q: string, limit = 20) {
  const r = await query(
    `SELECT b.psgc_code AS "psgcCode", b.name, b.level, p.name AS "parentName", p.level AS "parentLevel"
       FROM admin_boundaries b
       LEFT JOIN admin_boundaries p ON p.psgc_code = b.parent_psgc
      WHERE b.name ILIKE $1 OR b.psgc_code = $2
      ORDER BY (b.name ILIKE $3) DESC,
               similarity(b.name, $2) DESC,
               CASE b.level WHEN 'region' THEN 1 WHEN 'province' THEN 2 WHEN 'municipality' THEN 3 ELSE 4 END,
               b.name
      LIMIT $4`,
    [`%${q}%`, q, `${q}%`, limit],
  );
  return r.rows;
}

export async function getAreaDetail(psgc: string, publicOnly: boolean) {
  const area = await queryOne<Record<string, unknown> & { level: Level }>(
    `SELECT b.psgc_code AS "psgcCode", b.name, b.level, b.geo_type AS "geoType", b.parent_psgc AS "parentPsgc",
            b.region_psgc AS "regionPsgc", b.province_psgc AS "provincePsgc", b.municipality_psgc AS "municipalityPsgc",
            r.name AS "regionName", pr.name AS "provinceName", m.name AS "municipalityName", par.name AS "parentName",
            round(b.area_km2::numeric, 3) AS "areaKm2",
            CASE WHEN b.geom IS NULL THEN NULL ELSE
              json_build_array(ST_XMin(b.geom), ST_YMin(b.geom), ST_XMax(b.geom), ST_YMax(b.geom)) END AS bbox,
            pop.population, pop.households, pop.census_year AS "censusYear", pop.basis AS "populationBasis",
            (SELECT count(*) FROM admin_boundaries c WHERE c.parent_psgc = b.psgc_code) AS "childCount"
       FROM admin_boundaries b
       LEFT JOIN mv_area_population pop ON pop.psgc_code = b.psgc_code
       LEFT JOIN admin_boundaries r ON r.psgc_code = b.region_psgc
       LEFT JOIN admin_boundaries pr ON pr.psgc_code = b.province_psgc
       LEFT JOIN admin_boundaries m ON m.psgc_code = b.municipality_psgc
       LEFT JOIN admin_boundaries par ON par.psgc_code = b.parent_psgc
      WHERE b.psgc_code = $1`,
    [psgc],
  );
  if (!area) throw notFound(`Area ${psgc} was not found`);
  const col = ancestorColumn(area.level);
  const counts = await query<{ categoryCode: string; count: number }>(
    `SELECT f.category_code AS "categoryCode", count(*) AS count
       FROM facilities f
      WHERE f.${col} = $1 AND ${AVAILABLE_STATUS_SQL} ${publicOnly ? PUBLIC_FACILITY_FILTER : ''}
      GROUP BY f.category_code`,
    [psgc],
  );
  return { ...area, facilityCounts: counts.rows };
}

/**
 * Boundary polygons of one level as a GeoJSON FeatureCollection with
 * population and facility counts (for choropleths and drill-down maps).
 */
export async function boundaryGeoJson(opts: {
  level: Level;
  parent?: string;
  categories?: string[];
  publicOnly: boolean;
}): Promise<unknown> {
  const params: unknown[] = [opts.level, SIMPLIFY_TOLERANCE[opts.level]];
  let scope = '';
  if (opts.parent) {
    const p = await resolveArea(opts.parent);
    params.push(p.psgcCode);
    scope = `AND b.${boundaryScopeColumn(p.level)} = $${params.length}`;
  } else if (opts.level === 'municipality' || opts.level === 'barangay') {
    throw badRequest('Select a parent area to load city/municipality or barangay boundaries');
  }
  let categoryFilter = '';
  if (opts.categories?.length) {
    params.push(opts.categories);
    categoryFilter = `AND f.category_code = ANY($${params.length}::text[])`;
  }
  const col = ancestorColumn(opts.level);
  const r = await queryOne<{ fc: unknown }>(
    `WITH areas AS (
       SELECT b.psgc_code, b.name, b.level, b.geo_type, b.parent_psgc, b.area_km2, b.centroid,
              ST_AsGeoJSON(ST_SimplifyPreserveTopology(b.geom, $2), 5)::json AS geometry
         FROM admin_boundaries b
        WHERE b.level = $1 AND b.geom IS NOT NULL ${scope}
     ),
     counts AS (
       SELECT f.${col} AS psgc_code, count(*)::int AS n
         FROM facilities f
        WHERE f.${col} IN (SELECT psgc_code FROM areas)
          AND ${AVAILABLE_STATUS_SQL} ${categoryFilter} ${opts.publicOnly ? PUBLIC_FACILITY_FILTER : ''}
        GROUP BY f.${col}
     )
     SELECT json_build_object(
       'type', 'FeatureCollection',
       'features', COALESCE(json_agg(json_build_object(
         'type', 'Feature',
         'geometry', a.geometry,
         'properties', json_build_object(
           'psgc_code', a.psgc_code,
           'name', a.name,
           'level', a.level,
           'geo_type', a.geo_type,
           'parent_psgc', a.parent_psgc,
           'area_km2', round(a.area_km2::numeric, 3),
           -- Where the distance analyses measure from.
           'point', CASE WHEN a.centroid IS NOT NULL
                         THEN json_build_array(round(ST_X(a.centroid)::numeric, 5), round(ST_Y(a.centroid)::numeric, 5)) END,
           'population', p.population,
           'census_year', p.census_year,
           'facilities', COALESCE(c.n, 0)
         )
       ) ORDER BY a.name), '[]'::json)
     ) AS fc
     FROM areas a
     LEFT JOIN mv_area_population p ON p.psgc_code = a.psgc_code
     LEFT JOIN counts c ON c.psgc_code = a.psgc_code`,
    params,
  );
  return r?.fc ?? { type: 'FeatureCollection', features: [] };
}

export async function refreshAreaPopulation(): Promise<void> {
  await query('SELECT refresh_area_population()');
}
