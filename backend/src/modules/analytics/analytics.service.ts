import { query, queryOne } from '../../db/pool.js';
import { cached } from '../../utils/cache.js';
import { badRequest } from '../../utils/http-error.js';
import {
  ancestorColumn,
  boundaryScopeColumn,
  PUBLIC_FACILITY_FILTER,
  resolveArea,
  type AreaRef,
  type Level,
} from '../boundaries/boundaries.service.js';
import { getCategories, type Category } from '../categories/categories.service.js';
import { getSetting } from '../settings/settings.service.js';

const AVAILABLE = `f.status IN ('operational', 'unknown')`;

/** Visitors of the public portal never wait for a routine recount: they get the last result while it runs. */
const publicStale = (publicOnly: boolean) => (publicOnly ? 6 * 60 * 60_000 : 0);

/** Headline numbers for dashboards (optionally scoped to one area). */
export async function getOverview(publicOnly: boolean, areaCode?: string) {
  return cached(`overview:${publicOnly}:${areaCode ?? ''}`, 2 * 60_000, async () => {
    const area: AreaRef | null = areaCode ? await resolveArea(areaCode) : null;
    const params: unknown[] = [];
    let facilityScope = '';
    let boundaryScope = '';
    if (area) {
      params.push(area.psgcCode);
      facilityScope = `AND f.${ancestorColumn(area.level)} = $1`;
      boundaryScope = `AND b.${boundaryScopeColumn(area.level)} = $1`;
    }
    const visibility = publicOnly ? PUBLIC_FACILITY_FILTER : '';

    const [totals, byCategory, byStatus, levels, population] = await Promise.all([
      queryOne<Record<string, number>>(
        `SELECT count(*) AS facilities,
                count(*) FILTER (WHERE f.is_verified) AS verified,
                count(*) FILTER (WHERE f.name IS NULL) AS unnamed,
                count(*) FILTER (WHERE f.barangay_psgc IS NULL) AS unassigned
           FROM facilities f WHERE TRUE ${facilityScope} ${visibility}`,
        params,
      ),
      query<{ code: string; count: number }>(
        `SELECT f.category_code AS code, count(*) AS count
           FROM facilities f WHERE TRUE ${facilityScope} ${visibility}
          GROUP BY f.category_code`,
        params,
      ),
      query<{ status: string; count: number }>(
        `SELECT f.status, count(*) AS count FROM facilities f WHERE TRUE ${facilityScope} ${visibility}
          GROUP BY f.status ORDER BY count DESC`,
        params,
      ),
      query<{ level: string; count: number }>(
        `SELECT b.level, count(*) AS count FROM admin_boundaries b WHERE TRUE ${boundaryScope} GROUP BY b.level`,
        params,
      ),
      area
        ? queryOne<{ population: number | null; census_year: number | null }>(
            'SELECT population, census_year FROM mv_area_population WHERE psgc_code = $1',
            params,
          )
        : queryOne<{ population: number | null; census_year: number | null }>(
            `SELECT COALESCE(
                      (SELECT sum(population) FROM mv_area_population WHERE level = 'region'),
                      (SELECT sum(population) FROM mv_area_population WHERE level = 'barangay')) AS population,
                    (SELECT max(census_year) FROM mv_area_population) AS census_year`,
          ),
    ]);

    const categories = await getCategories();
    const countMap = new Map(byCategory.rows.map((r) => [r.code, r.count]));
    const levelMap = Object.fromEntries(levels.rows.map((r) => [r.level, r.count]));

    // Barangays with no available facility of each essential category inside them.
    const essential = await getSetting('analysis.essential_categories');
    const without = await query<{ code: string; barangays: number }>(
      `SELECT c.code,
              (SELECT count(*) FROM admin_boundaries b
                WHERE b.level = 'barangay' ${boundaryScope}
                  AND NOT EXISTS (SELECT 1 FROM facilities f
                                   WHERE f.barangay_psgc = b.psgc_code AND f.category_code = c.code
                                     AND ${AVAILABLE} ${visibility})) AS barangays
         FROM unnest($${params.length + 1}::text[]) AS c(code)`,
      [...params, essential],
    );

    const datasets = publicOnly
      ? null
      : await queryOne<Record<string, number>>(
          `SELECT count(*) AS total,
                  count(*) FILTER (WHERE is_published) AS published,
                  count(*) FILTER (WHERE status = 'importing') AS importing,
                  COALESCE(sum(record_count), 0) AS records
             FROM datasets`,
        );

    return {
      area,
      totals: {
        facilities: totals?.facilities ?? 0,
        verified: totals?.verified ?? 0,
        unnamed: totals?.unnamed ?? 0,
        unassigned: totals?.unassigned ?? 0,
        regions: levelMap.region ?? 0,
        provinces: levelMap.province ?? 0,
        municipalities: levelMap.municipality ?? 0,
        barangays: levelMap.barangay ?? 0,
        population: population?.population ?? null,
        censusYear: population?.census_year ?? null,
      },
      datasets,
      byCategory: categories.map((c) => ({
        code: c.code,
        name: c.name,
        groupCode: c.groupCode,
        groupName: c.groupName,
        count: countMap.get(c.code) ?? 0,
      })),
      byStatus: byStatus.rows,
      barangaysWithout: without.rows.map((r) => ({
        code: r.code,
        name: categories.find((c) => c.code === r.code)?.name ?? r.code,
        barangays: r.barangays,
      })),
    };
  }, publicStale(publicOnly));
}

export interface AreaStatRow {
  psgcCode: string;
  name: string;
  level: Level;
  areaKm2: number | null;
  population: number | null;
  households: number | null;
  censusYear: number | null;
  populationBasis: string | null;
  facilities: number;
  byCategory: Record<string, number>;
}

/** Population and facility counts for every area of one level (optionally inside a parent). */
export async function getAreaStats(opts: { level: Level; parent?: string; categories?: string[]; publicOnly: boolean }) {
  const key = `area-stats:${opts.publicOnly}:${opts.level}:${opts.parent ?? ''}:${(opts.categories ?? []).join(',')}`;
  return cached(key, 5 * 60_000, async () => {
    const params: unknown[] = [opts.level];
    let scope = '';
    if (opts.parent) {
      const parent = await resolveArea(opts.parent);
      params.push(parent.psgcCode);
      scope = `AND a.${boundaryScopeColumn(parent.level)} = $2`;
    } else if (opts.level === 'barangay') {
      throw badRequest('Select a parent area to list barangays');
    }
    let categoryFilter = '';
    if (opts.categories?.length) {
      params.push(opts.categories);
      categoryFilter = `AND f.category_code = ANY($${params.length}::text[])`;
    }
    const col = ancestorColumn(opts.level);
    const r = await query<AreaStatRow>(
      `WITH areas AS (
         SELECT a.psgc_code, a.name, a.level, a.area_km2 FROM admin_boundaries a WHERE a.level = $1 ${scope}
       ),
       counts AS (
         SELECT f.${col} AS psgc_code, f.category_code, count(*)::int AS n
           FROM facilities f
          WHERE f.${col} IN (SELECT psgc_code FROM areas) AND ${AVAILABLE} ${categoryFilter}
                ${opts.publicOnly ? PUBLIC_FACILITY_FILTER : ''}
          GROUP BY 1, 2
       ),
       agg AS (
         SELECT psgc_code, sum(n)::int AS total, jsonb_object_agg(category_code, n) AS by_category
           FROM counts GROUP BY psgc_code
       )
       SELECT a.psgc_code AS "psgcCode", a.name, a.level, round(a.area_km2::numeric, 3) AS "areaKm2",
              p.population, p.households, p.census_year AS "censusYear", p.basis AS "populationBasis",
              COALESCE(agg.total, 0) AS facilities, COALESCE(agg.by_category, '{}'::jsonb) AS "byCategory"
         FROM areas a
         LEFT JOIN mv_area_population p ON p.psgc_code = a.psgc_code
         LEFT JOIN agg ON agg.psgc_code = a.psgc_code
        ORDER BY a.name`,
      params,
    );
    return r.rows;
  }, publicStale(opts.publicOnly));
}

/** Adds ratios and planning-threshold shortfalls to area rows. */
export function enrichAreaStats(rows: AreaStatRow[], categories: Category[]) {
  const withThreshold = categories.filter((c) => c.populationPerFacility);
  return rows.map((r) => {
    const pop = r.population;
    const needs = withThreshold.map((c) => {
      const actual = r.byCategory[c.code] ?? 0;
      const needed = pop ? Math.ceil(pop / c.populationPerFacility!) : null;
      return {
        code: c.code,
        actual,
        needed,
        shortfall: needed === null ? null : Math.max(needed - actual, 0),
      };
    });
    return {
      ...r,
      density: pop && r.areaKm2 ? Math.round((pop / r.areaKm2) * 10) / 10 : null,
      facilitiesPer10k: pop ? Math.round((r.facilities / pop) * 10000 * 100) / 100 : null,
      personsPerFacility: pop && r.facilities ? Math.round(pop / r.facilities) : null,
      needs,
    };
  });
}

export function summarizeAreaStats(rows: ReturnType<typeof enrichAreaStats>) {
  const population = rows.reduce((s, r) => s + (r.population ?? 0), 0);
  const facilities = rows.reduce((s, r) => s + r.facilities, 0);
  const areaKm2 = rows.reduce((s, r) => s + (r.areaKm2 ?? 0), 0);
  return {
    areas: rows.length,
    areasWithPopulation: rows.filter((r) => r.population !== null).length,
    population,
    facilities,
    areaKm2: Math.round(areaKm2 * 10) / 10,
    facilitiesPer10k: population ? Math.round((facilities / population) * 10000 * 100) / 100 : null,
    totalShortfall: rows.reduce((s, r) => s + r.needs.reduce((a, n) => a + (n.shortfall ?? 0), 0), 0),
  };
}
