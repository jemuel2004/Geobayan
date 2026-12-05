import { query, queryOne } from '../../db/pool.js';
import { cached } from '../../utils/cache.js';
import { badRequest } from '../../utils/http-error.js';
import { boundaryScopeColumn, PUBLIC_FACILITY_FILTER, resolveArea, type AreaRef } from '../boundaries/boundaries.service.js';
import { getCategoryMap, type Category } from '../categories/categories.service.js';

const METERS_PER_DEGREE_MIN = 100_000; // see facility-importer.ts
const AVAILABLE = `f.status IN ('operational', 'unknown')`;
const MAX_BARANGAYS = 8000;

export interface BarangayAccessRow {
  psgcCode: string;
  name: string;
  municipalityPsgc: string | null;
  municipalityName: string | null;
  areaKm2: number | null;
  population: number | null;
  nearestId: number | null;
  nearestName: string | null;
  distanceM: number | null;
  withinRadiusCount: number;
  accessRatio: number | null;
  insideCount: number;
}

/**
 * Per-barangay accessibility for one facility category:
 *  - straight-line distance from the barangay's representative point to the
 *    nearest available facility (PostGIS KNN, refined on the spheroid)
 *  - number of facilities within the service radius
 *  - 2SFCA ratio (Luo & Wang 2003): each facility's supply is shared among the
 *    population within its radius, including barangays outside the study area
 *    to avoid edge effects.
 */
export async function computeBarangayAccess(area: AreaRef, category: Category, radiusM: number): Promise<BarangayAccessRow[]> {
  const scopeCol = boundaryScopeColumn(area.level);
  const key = `access:${area.psgcCode}:${category.code}:${radiusM}`;
  // Hours, not minutes: every import or edit clears the cache (bumpDataVersion) and the radius is part of the key.
  return cached(key, 6 * 60 * 60_000, async () => {
    const count = await queryOne<{ n: number }>(
      `SELECT count(*) AS n FROM admin_boundaries b WHERE b.level = 'barangay' AND b.${scopeCol} = $1`,
      [area.psgcCode],
    );
    if ((count?.n ?? 0) > MAX_BARANGAYS) {
      throw badRequest(`This area has ${count!.n} barangays. Choose a smaller area (max ${MAX_BARANGAYS}).`);
    }
    const r = await query<BarangayAccessRow>(
      `WITH area_bgy AS (
         SELECT b.psgc_code, b.name, b.municipality_psgc, b.centroid, b.area_km2
           FROM admin_boundaries b
          WHERE b.level = 'barangay' AND b.centroid IS NOT NULL AND b.${scopeCol} = $1
       ),
       -- 2SFCA step 1, once per facility (MATERIALIZED: inlined, the planner re-ran it for every barangay-facility
       -- pair, ~40,000 times for the schools of one region). Each facility's supply is shared among everyone within
       -- its radius, including barangays outside the study area, so there is no edge effect.
       fac_ratio AS MATERIALIZED (
         SELECT f.id, f.geom,
                1.0 / NULLIF((
                  SELECT sum(COALESCE(ap.population, 0))
                    FROM admin_boundaries b2
                    LEFT JOIN mv_area_population ap ON ap.psgc_code = b2.psgc_code
                   WHERE b2.level = 'barangay'
                     AND b2.centroid && ST_Expand(f.geom, $4)
                     AND ST_DWithin(b2.centroid::geography, f.geom::geography, $3)
                ), 0) AS ratio
           FROM facilities f
          WHERE f.category_code = $2 AND ${AVAILABLE}
            AND f.geom && (SELECT ST_Expand(ST_Extent(centroid)::geometry, $4) FROM area_bgy)
       ),
       -- 2SFCA step 2: each barangay sums the ratios of the facilities within its radius. Walked from the facilities
       -- (each one probes the barangay index), never by comparing every facility with every barangay. Any facility
       -- within reach of the area's barangays lies inside the expanded extent of fac_ratio.
       access AS (
         SELECT b.psgc_code, count(*)::int AS within_radius, sum(fr.ratio) AS access_ratio
           FROM fac_ratio fr
           JOIN admin_boundaries b ON b.level = 'barangay' AND b.centroid IS NOT NULL AND b.${scopeCol} = $1
                                  AND b.centroid && ST_Expand(fr.geom, $4)
                                  AND ST_DWithin(b.centroid::geography, fr.geom::geography, $3)
          GROUP BY b.psgc_code
       ),
       inside AS (
         SELECT f.barangay_psgc AS psgc_code, count(*)::int AS n
           FROM facilities f
          WHERE f.category_code = $2 AND ${AVAILABLE}
            AND f.barangay_psgc IN (SELECT psgc_code FROM area_bgy)
          GROUP BY f.barangay_psgc
       )
       SELECT a.psgc_code AS "psgcCode", a.name, a.municipality_psgc AS "municipalityPsgc", m.name AS "municipalityName",
              round(a.area_km2::numeric, 3) AS "areaKm2", ap.population,
              nn.id AS "nearestId", nn.name AS "nearestName", round(nn.distance_m::numeric, 1) AS "distanceM",
              COALESCE(ac.within_radius, 0) AS "withinRadiusCount", ac.access_ratio AS "accessRatio",
              COALESCE(ins.n, 0) AS "insideCount"
         FROM area_bgy a
         LEFT JOIN mv_area_population ap ON ap.psgc_code = a.psgc_code
         LEFT JOIN admin_boundaries m ON m.psgc_code = a.municipality_psgc
         LEFT JOIN access ac ON ac.psgc_code = a.psgc_code
         LEFT JOIN inside ins ON ins.psgc_code = a.psgc_code
         LEFT JOIN LATERAL (
           SELECT c.id, c.name, ST_Distance(c.geom::geography, a.centroid::geography) AS distance_m
             FROM (
               SELECT f.id, f.name, f.geom
                 FROM facilities f
                WHERE f.category_code = $2 AND ${AVAILABLE}
                ORDER BY f.geom <-> a.centroid
                LIMIT 5
             ) c
            ORDER BY distance_m
            LIMIT 1
         ) nn ON true
        ORDER BY a.name`,
      [area.psgcCode, category.code, radiusM, radiusM / METERS_PER_DEGREE_MIN],
    );
    return r.rows;
  });
}

export const DISTANCE_BANDS = [
  { key: '0-1', label: 'Under 1 km', max: 1000 },
  { key: '1-2', label: '1 to 2 km', max: 2000 },
  { key: '2-5', label: '2 to 5 km', max: 5000 },
  { key: '5-10', label: '5 to 10 km', max: 10000 },
  { key: '10+', label: '10 km or more', max: Infinity },
] as const;

export interface CoverageSummary {
  barangays: number;
  barangaysCovered: number;
  population: number;
  populationCovered: number;
  populationCoverage: number | null;
  barangayCoverage: number | null;
  meanDistanceM: number | null; // population-weighted
  maxDistanceM: number | null;
  barangaysWithoutFacilityInside: number;
}

export function summarizeCoverage(rows: BarangayAccessRow[], radiusM: number) {
  let population = 0;
  let populationCovered = 0;
  let covered = 0;
  let weightedDistance = 0;
  let weight = 0;
  let maxDistance: number | null = null;
  let withoutInside = 0;
  const bands = DISTANCE_BANDS.map((b) => ({ key: b.key, label: b.label, barangays: 0, population: 0 }));
  const none = { key: 'none', label: 'No facility found', barangays: 0, population: 0 };

  for (const r of rows) {
    const pop = r.population ?? 0;
    population += pop;
    if (r.insideCount === 0) withoutInside += 1;
    if (r.distanceM === null) {
      none.barangays += 1;
      none.population += pop;
      continue;
    }
    if (r.distanceM <= radiusM) {
      covered += 1;
      populationCovered += pop;
    }
    maxDistance = maxDistance === null ? r.distanceM : Math.max(maxDistance, r.distanceM);
    const w = r.population ?? 1;
    weightedDistance += r.distanceM * w;
    weight += w;
    const band = bands[DISTANCE_BANDS.findIndex((b) => r.distanceM! < b.max)]!;
    band.barangays += 1;
    band.population += pop;
  }

  const summary: CoverageSummary = {
    barangays: rows.length,
    barangaysCovered: covered,
    population,
    populationCovered,
    populationCoverage: population > 0 ? populationCovered / population : null,
    barangayCoverage: rows.length ? covered / rows.length : null,
    meanDistanceM: weight > 0 ? Math.round(weightedDistance / weight) : null,
    maxDistanceM: maxDistance === null ? null : Math.round(maxDistance),
    barangaysWithoutFacilityInside: withoutInside,
  };
  return { summary, bands: none.barangays ? [...bands, none] : bands };
}

/** Coverage per city/municipality (for province or region scopes). */
export function coverageByMunicipality(rows: BarangayAccessRow[], radiusM: number) {
  const groups = new Map<string, BarangayAccessRow[]>();
  for (const r of rows) {
    const key = r.municipalityPsgc ?? 'unknown';
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([psgcCode, list]) => ({
      psgcCode,
      name: list[0]?.municipalityName ?? 'Unassigned',
      ...summarizeCoverage(list, radiusM).summary,
    }))
    .sort((a, b) => (a.populationCoverage ?? 0) - (b.populationCoverage ?? 0));
}

export async function resolveCategory(code: string): Promise<Category> {
  const category = (await getCategoryMap()).get(code);
  if (!category) throw badRequest(`Unknown category "${code}"`);
  return category;
}

/** Coverage analysis: who is within the service radius of a facility category? */
export async function buildCoverage(areaCode: string, categoryCode: string, radius?: number) {
  const [area, category] = await Promise.all([resolveArea(areaCode), resolveCategory(categoryCode)]);
  const radiusM = radius ?? category.serviceRadiusM;
  const rows = await computeBarangayAccess(area, category, radiusM);
  const { summary, bands } = summarizeCoverage(rows, radiusM);
  return {
    area,
    category: { code: category.code, name: category.name, serviceRadiusM: category.serviceRadiusM },
    radiusM,
    summary,
    bands,
    byMunicipality: area.level === 'province' || area.level === 'region' ? coverageByMunicipality(rows, radiusM) : [],
    rows,
    method:
      'Straight-line (geodesic) distance from each barangay representative point to the nearest operational facility. ' +
      'Road travel distances are longer; treat results as a lower bound of actual travel effort.',
  };
}

export async function nearestFacilities(opts: {
  lat: number;
  lon: number;
  category?: string;
  limit: number;
  publicOnly: boolean;
}) {
  const params: unknown[] = [opts.lon, opts.lat, opts.limit];
  let categoryFilter = '';
  if (opts.category) {
    params.push(opts.category);
    categoryFilter = `AND f.category_code = $${params.length}`;
  }
  const r = await query(
    `WITH origin AS (SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326) AS g),
     candidates AS (
       SELECT f.id, f.name, f.category_code, f.status, f.geom, f.barangay_psgc, f.municipality_psgc
         FROM facilities f, origin
        WHERE ${AVAILABLE} ${categoryFilter} ${opts.publicOnly ? PUBLIC_FACILITY_FILTER : ''}
        ORDER BY f.geom <-> origin.g
        LIMIT $3 * 3
     )
     SELECT c.id, c.name, c.category_code AS "categoryCode", fc.name AS "categoryName", c.status,
            round(ST_Distance(c.geom::geography, origin.g::geography)::numeric, 1) AS "distanceM",
            round(degrees(ST_Azimuth(origin.g, c.geom))::numeric, 0) AS "bearingDeg",
            round(ST_Y(c.geom)::numeric, 6) AS lat, round(ST_X(c.geom)::numeric, 6) AS lon,
            m.name AS "municipalityName", b.name AS "barangayName"
       FROM candidates c
       CROSS JOIN origin
       JOIN facility_categories fc ON fc.code = c.category_code
       LEFT JOIN admin_boundaries b ON b.psgc_code = c.barangay_psgc
       LEFT JOIN admin_boundaries m ON m.psgc_code = c.municipality_psgc
      ORDER BY "distanceM"
      LIMIT $3`,
    params,
  );
  return r.rows;
}

/** Dissolved service-area polygons (buffers of the service radius) around facilities near the area. */
export async function serviceAreas(area: AreaRef, category: Category, radiusM: number) {
  const scopeCol = boundaryScopeColumn(area.level);
  return cached(`service-areas:${area.psgcCode}:${category.code}:${radiusM}`, 10 * 60_000, async () => {
    const row = await queryOne<{ geometry: unknown; n: number }>(
      `WITH extent AS (
         SELECT ST_Expand(ST_Extent(b.geom)::geometry, $3 / 100000.0) AS env
           FROM admin_boundaries b WHERE b.level = 'barangay' AND b.${scopeCol} = $1
       ),
       fac AS (
         SELECT f.geom FROM facilities f, extent
          WHERE f.category_code = $2 AND ${AVAILABLE} AND f.geom && extent.env
          LIMIT 2000
       )
       SELECT ST_AsGeoJSON(ST_SimplifyPreserveTopology(
                ST_Union(ST_Buffer(fac.geom::geography, $3, 'quad_segs=8')::geometry), 0.0001), 5)::json AS geometry,
              count(*)::int AS n
         FROM fac`,
      [area.psgcCode, category.code, radiusM],
    );
    return {
      type: 'FeatureCollection',
      features: row?.geometry
        ? [{ type: 'Feature', geometry: row.geometry, properties: { category: category.code, radiusM, facilities: row.n } }]
        : [],
    };
  });
}
