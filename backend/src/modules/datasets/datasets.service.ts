import type { PoolClient } from 'pg';
import { query, queryOne } from '../../db/pool.js';
import { notFound } from '../../utils/http-error.js';
import type { DatasetKind } from './import/types.js';

/**
 * Deletes the boundaries of the given datasets and clears facility references
 * to them. Used only for synthetic demo data: polygons of real boundary
 * datasets are kept when their dataset record is deleted.
 */
export async function deleteDatasetBoundaries(client: PoolClient, datasetIds: string[]): Promise<number> {
  const removed = await client.query<{ psgc_code: string }>(
    'DELETE FROM admin_boundaries WHERE dataset_id = ANY($1::uuid[]) RETURNING psgc_code',
    [datasetIds],
  );
  const codes = removed.rows.map((r) => r.psgc_code);
  if (codes.length) {
    await client.query(
      `UPDATE facilities SET barangay_psgc = NULL, municipality_psgc = NULL, province_psgc = NULL, region_psgc = NULL
        WHERE barangay_psgc = ANY($1) OR municipality_psgc = ANY($1) OR province_psgc = ANY($1) OR region_psgc = ANY($1)`,
      [codes],
    );
  }
  return codes.length;
}

export const DATASET_COLUMNS = `d.id, d.name, d.description, d.kind, d.source_name AS "sourceName", d.source_url AS "sourceUrl",
  d.license, d.attribution, d.coverage_area AS "coverageArea", d.status, d.is_published AS "isPublished",
  d.is_demo AS "isDemo", d.record_count AS "recordCount", d.quality, d.created_at AS "createdAt",
  d.updated_at AS "updatedAt", d.published_at AS "publishedAt", u.full_name AS "createdByName"`;

export interface DatasetRow {
  id: string;
  name: string;
  kind: DatasetKind;
  sourceName: string | null;
  status: string;
  isPublished: boolean;
  recordCount: number;
  [key: string]: unknown;
}

export async function getDataset(id: string): Promise<DatasetRow> {
  const row = await queryOne<DatasetRow>(
    `SELECT ${DATASET_COLUMNS} FROM datasets d LEFT JOIN users u ON u.id = d.created_by WHERE d.id = $1`,
    [id],
  );
  if (!row) throw notFound('Dataset not found');
  return row;
}

export async function refreshDatasetCount(datasetId: string, kind: DatasetKind): Promise<number> {
  const table = kind === 'facilities' ? 'facilities' : kind === 'population' ? 'population_stats' : 'admin_boundaries';
  const r = await queryOne<{ n: number }>(
    `UPDATE datasets SET record_count = (SELECT count(*) FROM ${table} WHERE dataset_id = $1)
      WHERE id = $1 RETURNING record_count AS n`,
    [datasetId],
  );
  return r?.n ?? 0;
}

/** The dataset that holds facilities added one by one in the admin portal. */
export async function getManualDatasetId(userId: string | null): Promise<string> {
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM datasets WHERE kind = 'facilities' AND source_name = 'Manual entry (admin portal)' ORDER BY created_at LIMIT 1`,
  );
  if (existing) return existing.id;
  const created = await queryOne<{ id: string }>(
    `INSERT INTO datasets (name, description, kind, source_name, license, status, created_by)
     VALUES ('Manual entries', 'Facilities added or corrected individually by LGU staff.', 'facilities',
             'Manual entry (admin portal)', 'LGU-owned', 'ready', $1)
     RETURNING id`,
    [userId],
  );
  return created!.id;
}

export async function getDatasetStats(id: string, kind: DatasetKind): Promise<Record<string, unknown>> {
  if (kind === 'facilities') {
    const [summary, byCategory, byStatus] = await Promise.all([
      queryOne(
        `SELECT count(*) AS total,
                count(*) FILTER (WHERE is_verified) AS verified,
                count(*) FILTER (WHERE name IS NULL) AS unnamed,
                count(*) FILTER (WHERE barangay_psgc IS NULL) AS unassigned,
                count(DISTINCT municipality_psgc) AS municipalities,
                CASE WHEN count(*) = 0 THEN NULL ELSE
                  json_build_array(ST_XMin(ST_Extent(geom)), ST_YMin(ST_Extent(geom)),
                                   ST_XMax(ST_Extent(geom)), ST_YMax(ST_Extent(geom))) END AS bbox
           FROM facilities WHERE dataset_id = $1`,
        [id],
      ),
      query(
        `SELECT f.category_code AS code, c.name, count(*) AS count
           FROM facilities f JOIN facility_categories c ON c.code = f.category_code
          WHERE f.dataset_id = $1 GROUP BY f.category_code, c.name, c.sort_order ORDER BY c.sort_order`,
        [id],
      ),
      query(`SELECT status, count(*) AS count FROM facilities WHERE dataset_id = $1 GROUP BY status ORDER BY count DESC`, [id]),
    ]);
    return { ...summary, byCategory: byCategory.rows, byStatus: byStatus.rows };
  }
  if (kind === 'population') {
    const summary = await queryOne(
      `SELECT count(*) AS total,
              count(DISTINCT year) AS years,
              min(year) AS "firstYear", max(year) AS "lastYear",
              count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM admin_boundaries b WHERE b.psgc_code = p.psgc_code)) AS unmatched
         FROM population_stats p WHERE dataset_id = $1`,
      [id],
    );
    const byYear = await query(
      `SELECT year, count(*) AS records, sum(population) AS population FROM population_stats
        WHERE dataset_id = $1 GROUP BY year ORDER BY year`,
      [id],
    );
    return { ...summary, byYear: byYear.rows };
  }
  const summary = await queryOne(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE level <> 'region' AND parent_psgc IS NULL) AS orphans,
            round(sum(area_km2)::numeric, 1) AS "areaKm2"
       FROM admin_boundaries WHERE dataset_id = $1`,
    [id],
  );
  const byLevel = await query(
    `SELECT level, count(*) AS count FROM admin_boundaries WHERE dataset_id = $1 GROUP BY level
      ORDER BY CASE level WHEN 'region' THEN 1 WHEN 'province' THEN 2 WHEN 'municipality' THEN 3 ELSE 4 END`,
    [id],
  );
  return { ...summary, byLevel: byLevel.rows };
}

export async function getDatasetRecords(id: string, kind: DatasetKind, limit: number, offset: number) {
  if (kind === 'facilities') {
    return (
      await query(
        `SELECT f.id, f.name, f.category_code AS "categoryCode", f.status, f.source, f.source_id AS "sourceId",
                f.is_verified AS "isVerified", b.name AS "barangayName", m.name AS "municipalityName",
                round(ST_Y(f.geom)::numeric, 6) AS lat, round(ST_X(f.geom)::numeric, 6) AS lon
           FROM facilities f
           LEFT JOIN admin_boundaries b ON b.psgc_code = f.barangay_psgc
           LEFT JOIN admin_boundaries m ON m.psgc_code = f.municipality_psgc
          WHERE f.dataset_id = $1 ORDER BY f.id LIMIT $2 OFFSET $3`,
        [id, limit, offset],
      )
    ).rows;
  }
  if (kind === 'population') {
    return (
      await query(
        `SELECT p.psgc_code AS "psgcCode", b.name, b.level, p.year, p.population, p.households
           FROM population_stats p LEFT JOIN admin_boundaries b ON b.psgc_code = p.psgc_code
          WHERE p.dataset_id = $1 ORDER BY p.psgc_code, p.year LIMIT $2 OFFSET $3`,
        [id, limit, offset],
      )
    ).rows;
  }
  return (
    await query(
      `SELECT psgc_code AS "psgcCode", name, level, geo_type AS "geoType", parent_psgc AS "parentPsgc",
              round(area_km2::numeric, 3) AS "areaKm2"
         FROM admin_boundaries WHERE dataset_id = $1 ORDER BY psgc_code LIMIT $2 OFFSET $3`,
      [id, limit, offset],
    )
  ).rows;
}
