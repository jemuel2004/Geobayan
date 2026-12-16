import type { PoolClient } from 'pg';
import { query, queryOne, type Queryable } from '../../db/pool.js';
import { toCsv } from '../../utils/csv.js';
import { notFound } from '../../utils/http-error.js';
import { ancestorColumn, PUBLIC_FACILITY_FILTER, resolveArea } from '../boundaries/boundaries.service.js';

export const FACILITY_DETAIL_SQL = `
  SELECT f.id, f.name, f.category_code AS "categoryCode", c.name AS "categoryName", c.group_code AS "groupCode",
         g.name AS "groupName", f.source, f.source_id AS "sourceId", f.address, f.status, f.is_verified AS "isVerified",
         f.capacity, f.attributes, round(ST_Y(f.geom)::numeric, 7) AS lat, round(ST_X(f.geom)::numeric, 7) AS lon,
         f.barangay_psgc AS "barangayPsgc", b.name AS "barangayName", f.municipality_psgc AS "municipalityPsgc", m.name AS "municipalityName",
         p.name AS "provinceName", r.name AS "regionName",
         f.dataset_id AS "datasetId", d.name AS "datasetName", d.source_name AS "datasetSource",
         d.license AS "datasetLicense", d.attribution AS "datasetAttribution",
         f.photo_id AS "photoId", ph.created_at AS "photoAddedAt",
         f.created_at AS "createdAt", f.updated_at AS "updatedAt"
    FROM facilities f
    JOIN facility_categories c ON c.code = f.category_code
    JOIN facility_groups g ON g.code = c.group_code
    LEFT JOIN datasets d ON d.id = f.dataset_id
    LEFT JOIN media ph ON ph.id = f.photo_id
    LEFT JOIN admin_boundaries b ON b.psgc_code = f.barangay_psgc
    LEFT JOIN admin_boundaries m ON m.psgc_code = f.municipality_psgc
    LEFT JOIN admin_boundaries p ON p.psgc_code = f.province_psgc
    LEFT JOIN admin_boundaries r ON r.psgc_code = f.region_psgc`;

export async function getFacility(id: number, publicOnly: boolean) {
  const row = await queryOne(
    `${FACILITY_DETAIL_SQL} WHERE f.id = $1 ${publicOnly ? 'AND d.is_published' : ''}`,
    [id],
  );
  if (!row) throw notFound('Facility not found');
  return row;
}

export interface FacilityListFilter {
  q?: string;
  categories?: string[];
  group?: string;
  area?: string;
  dataset?: string;
  status?: string;
  verified?: boolean;
  unassigned?: boolean;
  unnamed?: boolean;
  page: number;
  pageSize: number;
  sort: 'name' | 'updated' | 'category';
}

export async function listFacilities(filter: FacilityListFilter, publicOnly: boolean) {
  const params: unknown[] = [];
  const where: string[] = ['TRUE'];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('$?', `$${params.length}`));
  };
  if (filter.q) add('f.name ILIKE $?', `%${filter.q}%`);
  if (filter.categories?.length) add('f.category_code = ANY($?::text[])', filter.categories);
  if (filter.group) add('c.group_code = $?', filter.group);
  if (filter.dataset) add('f.dataset_id = $?', filter.dataset);
  if (filter.status) add('f.status = $?', filter.status);
  if (filter.verified !== undefined) add('f.is_verified = $?', filter.verified);
  if (filter.unassigned) where.push('f.barangay_psgc IS NULL');
  if (filter.unnamed) where.push('f.name IS NULL');
  if (filter.area) {
    const area = await resolveArea(filter.area);
    add(`f.${ancestorColumn(area.level)} = $?`, area.psgcCode);
  }
  if (publicOnly) where.push(`TRUE ${PUBLIC_FACILITY_FILTER}`);

  const order =
    filter.sort === 'updated' ? 'f.updated_at DESC, f.id DESC'
    : filter.sort === 'category' ? 'c.sort_order, f.name NULLS LAST, f.id'
    : 'f.name NULLS LAST, f.id';
  const whereSql = where.join(' AND ');
  const from = 'FROM facilities f JOIN facility_categories c ON c.code = f.category_code';

  const total = await queryOne<{ n: number }>(`SELECT count(*) AS n ${from} WHERE ${whereSql}`, params);
  const rows = await query(
    `SELECT f.id, f.name, f.category_code AS "categoryCode", c.name AS "categoryName", c.group_code AS "groupCode",
            f.status, f.is_verified AS "isVerified", f.source, f.address,
            round(ST_Y(f.geom)::numeric, 6) AS lat, round(ST_X(f.geom)::numeric, 6) AS lon,
            b.name AS "barangayName", m.name AS "municipalityName", f.updated_at AS "updatedAt"
       ${from}
       LEFT JOIN admin_boundaries b ON b.psgc_code = f.barangay_psgc
       LEFT JOIN admin_boundaries m ON m.psgc_code = f.municipality_psgc
      WHERE ${whereSql}
      ORDER BY ${order}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { data: rows.rows, total: total?.n ?? 0, page: filter.page, pageSize: filter.pageSize };
}

/** Every published facility of one area as a table (at most a region: about 13,000 rows), each with its source and license. */
export async function facilitiesCsv(code: string): Promise<{ place: string; csv: string }> {
  const area = await resolveArea(code);
  const r = await query(
    `SELECT f.id, f.name, c.name AS type, f.status, f.is_verified AS verified, f.address,
            round(ST_Y(f.geom)::numeric, 6) AS latitude, round(ST_X(f.geom)::numeric, 6) AS longitude,
            b.name AS barangay, f.barangay_psgc AS psgc, m.name AS municipality, p.name AS province, rg.name AS region,
            d.source_name AS source, d.license
       FROM facilities f
       JOIN facility_categories c ON c.code = f.category_code
       JOIN datasets d ON d.id = f.dataset_id AND d.is_published
       LEFT JOIN admin_boundaries b ON b.psgc_code = f.barangay_psgc
       LEFT JOIN admin_boundaries m ON m.psgc_code = f.municipality_psgc
       LEFT JOIN admin_boundaries p ON p.psgc_code = f.province_psgc
       LEFT JOIN admin_boundaries rg ON rg.psgc_code = f.region_psgc
      WHERE f.${ancestorColumn(area.level)} = $1
      ORDER BY c.sort_order, f.name NULLS LAST, f.id`,
    [area.psgcCode],
  );
  const csv = toCsv(r.rows, [
    { key: 'id', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'type', label: 'Type' },
    { key: 'status', label: 'Status' },
    { key: 'verified', label: 'Verified by the LGU' },
    { key: 'address', label: 'Address' },
    { key: 'latitude', label: 'Latitude' },
    { key: 'longitude', label: 'Longitude' },
    { key: 'barangay', label: 'Barangay' },
    { key: 'psgc', label: 'Barangay PSGC code' },
    { key: 'municipality', label: 'City or municipality' },
    { key: 'province', label: 'Province' },
    { key: 'region', label: 'Region' },
    { key: 'source', label: 'Source' },
    { key: 'license', label: 'License' },
  ]);
  return { place: area.name, csv };
}

/** Points inside a bounding box as GeoJSON, for other programs (the maps of the website use vector tiles). */
export async function facilitiesInBbox(opts: {
  bbox: [number, number, number, number];
  categories?: string[];
  limit: number;
  publicOnly: boolean;
}) {
  const params: unknown[] = [...opts.bbox, opts.limit + 1];
  let categoryFilter = '';
  if (opts.categories?.length) {
    params.push(opts.categories);
    categoryFilter = `AND f.category_code = ANY($${params.length}::text[])`;
  }
  const r = await query<{ id: number; name: string | null; category: string; group: string; status: string; verified: boolean; lon: number; lat: number }>(
    `SELECT f.id, f.name, f.category_code AS category, c.group_code AS "group", f.status, f.is_verified AS verified,
            ST_X(f.geom) AS lon, ST_Y(f.geom) AS lat
       FROM facilities f JOIN facility_categories c ON c.code = f.category_code
      WHERE f.geom && ST_MakeEnvelope($1, $2, $3, $4, 4326) ${categoryFilter}
        ${opts.publicOnly ? PUBLIC_FACILITY_FILTER : ''}
      LIMIT $5`,
    params,
  );
  const truncated = r.rows.length > opts.limit;
  const rows = truncated ? r.rows.slice(0, opts.limit) : r.rows;
  return {
    type: 'FeatureCollection' as const,
    truncated,
    features: rows.map((row) => ({
      type: 'Feature' as const,
      id: row.id,
      geometry: { type: 'Point' as const, coordinates: [row.lon, row.lat] },
      properties: { id: row.id, name: row.name, category: row.category, group: row.group, status: row.status, verified: row.verified },
    })),
  };
}

export async function searchFacilities(q: string, publicOnly: boolean, limit = 15) {
  const r = await query(
    `SELECT f.id, f.name, f.category_code AS "categoryCode", c.name AS "categoryName",
            f.municipality_psgc AS "municipalityPsgc", m.name AS "municipalityName", round(ST_Y(f.geom)::numeric, 6) AS lat, round(ST_X(f.geom)::numeric, 6) AS lon
       FROM facilities f
       JOIN facility_categories c ON c.code = f.category_code
       LEFT JOIN admin_boundaries m ON m.psgc_code = f.municipality_psgc
      WHERE f.name ILIKE $1 ${publicOnly ? PUBLIC_FACILITY_FILTER : ''}
      ORDER BY similarity(f.name, $2) DESC, f.name
      LIMIT $3`,
    [`%${q}%`, q, limit],
  );
  return r.rows;
}

/** Re-runs the barangay assignment for a single facility after it moved. */
export async function assignFacilityArea(id: number, client: Queryable | PoolClient): Promise<void> {
  await client.query(
    `WITH target AS (
       SELECT f.id,
              COALESCE(
                (SELECT b.psgc_code FROM admin_boundaries b
                  WHERE b.level = 'barangay' AND ST_Intersects(b.geom, f.geom) LIMIT 1),
                (SELECT b.psgc_code FROM admin_boundaries b
                  WHERE b.level = 'barangay' AND b.geom && ST_Expand(f.geom, 0.01)
                  ORDER BY b.geom <-> f.geom LIMIT 1)
              ) AS psgc
         FROM facilities f WHERE f.id = $1
     )
     UPDATE facilities f
        SET barangay_psgc = b.psgc_code, municipality_psgc = b.municipality_psgc,
            province_psgc = b.province_psgc, region_psgc = b.region_psgc
       FROM target t
       LEFT JOIN admin_boundaries b ON b.psgc_code = t.psgc
      WHERE f.id = t.id`,
    [id],
  );
}
