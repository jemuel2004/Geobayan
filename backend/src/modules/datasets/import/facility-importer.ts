import { env } from '../../../config/env.js';
import { pool, withTransaction } from '../../../db/pool.js';
import { badRequest } from '../../../utils/http-error.js';
import { getCategories } from '../../categories/categories.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { buildCategoryResolver, normalizeFacility, type NormalizedFacility } from './normalize.js';
import { IssueLog, readRecords } from './readers.js';
import { analyze, throttle } from './slices.js';
import type { DuplicateIssue, ImportContext, ImportOutcome, ImportProgress, RowIssue } from './types.js';

const BATCH_SIZE = 1000;
// One degree is >= ~103 km everywhere in the Philippines (|lat| < 21.5), so
// radius / 100 km gives a safe bounding-box prefilter for index use.
const METERS_PER_DEGREE_MIN = 100_000;
// Planner statistics are refreshed after an import that changed at least this many facilities.
const ANALYZE_AFTER_CHANGES = 1000;

type StagedRow = NormalizedFacility & { row: number };

async function stageBatch(jobId: string, rows: StagedRow[]): Promise<void> {
  await pool.query(
    `INSERT INTO staging_facilities
       (job_id, row_num, category_code, name, source, source_id, address, status, capacity, attributes, geom)
     SELECT $1, t.row_num, t.category_code, t.name, t.source, t.source_id, t.address, t.status, t.capacity,
            t.attributes::jsonb, ST_SetSRID(ST_MakePoint(t.lon, t.lat), 4326)
       FROM unnest($2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
                   $9::int[], $10::text[], $11::float8[], $12::float8[])
         AS t(row_num, category_code, name, source, source_id, address, status, capacity, attributes, lon, lat)`,
    [
      jobId,
      rows.map((r) => r.row),
      rows.map((r) => r.categoryCode),
      rows.map((r) => r.name),
      rows.map((r) => r.source),
      rows.map((r) => r.sourceId),
      rows.map((r) => r.address),
      rows.map((r) => r.status),
      rows.map((r) => r.capacity),
      rows.map((r) => JSON.stringify(r.attributes)),
      rows.map((r) => r.lon),
      rows.map((r) => r.lat),
    ],
  );
}

// The merge runs in slices of staged rows ($2..$3 = row_num range). Every statement of a slice is short
// (well under half a second for 500 rows), so sign-in, maps and other requests get the database between
// them (see slices.ts); only the two statements that write facilities share a transaction. $4 = the
// highest facility id before this import: rows are only matched against facilities that existed before it,
// exactly as when the whole file was merged at once; earlier rows of the same file are covered by the
// in-file rule.
const MERGE_SLICE = 500;

// Exact match on (source, source_id): the row updates the existing facility.
const SQL_MATCH_SOURCE = `
  UPDATE staging_facilities s
     SET resolution = 'update', match_id = f.id
    FROM facilities f
   WHERE s.job_id = $1 AND s.row_num BETWEEN $2 AND $3 AND s.source_id IS NOT NULL
     AND f.source = s.source AND f.source_id = s.source_id AND f.id <= $4`;

// Same category, within radius and similar name (or both unnamed) as an EARLIER row of the same file.
// $4 = radius in degrees (index prefilter), $5 = meters, $6 = similarity. min(row_num + 0) keeps the
// planner on the geometry index instead of walking the file in row order.
const SQL_INFILE_DUPLICATES = `
  WITH d AS (
    SELECT s.row_num,
           (SELECT min(s2.row_num + 0)
              FROM staging_facilities s2
             WHERE s2.job_id = s.job_id
               AND s2.geom && ST_Expand(s.geom, $4)
               AND s2.row_num < s.row_num
               AND s2.category_code = s.category_code
               AND ST_DWithin(s2.geom::geography, s.geom::geography, $5)
               AND ((s.name IS NULL AND s2.name IS NULL) OR similarity(lower(s2.name), lower(s.name)) >= $6)) AS dup_of
      FROM staging_facilities s
     WHERE s.job_id = $1 AND s.row_num BETWEEN $2 AND $3 AND s.resolution IS NULL
  )
  UPDATE staging_facilities s
     SET resolution = 'duplicate', dup_of_row = d.dup_of
    FROM d
   WHERE s.job_id = $1 AND s.row_num = d.row_num AND d.dup_of IS NOT NULL`;

// Same rule against facilities already in the database (before this import).
const SQL_EXISTING_DUPLICATES = `
  WITH m AS (
    SELECT s.row_num,
           (SELECT f.id
              FROM facilities f
             WHERE f.category_code = s.category_code
               AND f.id <= $4
               AND f.geom && ST_Expand(s.geom, $5)
               AND ST_DWithin(f.geom::geography, s.geom::geography, $6)
               AND ((s.name IS NULL AND f.name IS NULL) OR similarity(lower(f.name), lower(s.name)) >= $7)
             ORDER BY f.geom <-> s.geom
             LIMIT 1) AS match_id
      FROM staging_facilities s
     WHERE s.job_id = $1 AND s.row_num BETWEEN $2 AND $3 AND s.resolution IS NULL
  )
  UPDATE staging_facilities s
     SET resolution = 'duplicate', match_id = m.match_id
    FROM m
   WHERE s.job_id = $1 AND s.row_num = m.row_num AND m.match_id IS NOT NULL`;

const SQL_MARK_INSERTS = `
  UPDATE staging_facilities SET resolution = 'insert'
   WHERE job_id = $1 AND row_num BETWEEN $2 AND $3 AND resolution IS NULL`;

// The barangay (and its municipality, province and region) of every row that will be saved, worked out on
// the staged rows so each facility is written only once: the barangay polygon containing the point, else
// the nearest barangay within ~1 km, looked up point by point through the boundary index. Same rule as
// assign_facility_admin_areas_range (migration 010). No barangay found: the codes stay empty.
const SQL_LINK_AREAS = `
  WITH found AS MATERIALIZED (
    SELECT s.row_num, COALESCE(inside.code, nearest.code) AS code
      FROM staging_facilities s
      LEFT JOIN LATERAL (
        SELECT b.psgc_code AS code
          FROM admin_boundaries b
         WHERE b.level = 'barangay' AND b.geom && s.geom AND ST_Intersects(b.geom, s.geom)
         LIMIT 1) inside ON true
      LEFT JOIN LATERAL (
        SELECT b.psgc_code AS code
          FROM admin_boundaries b
         WHERE inside.code IS NULL AND b.level = 'barangay' AND b.geom && ST_Expand(s.geom, 0.01)
         ORDER BY b.geom <-> s.geom
         LIMIT 1) nearest ON true
     WHERE s.job_id = $1 AND s.row_num BETWEEN $2 AND $3 AND s.resolution IN ('insert', 'update')
  )
  UPDATE staging_facilities s
     SET barangay_psgc     = b.psgc_code,
         municipality_psgc = b.municipality_psgc,
         province_psgc     = b.province_psgc,
         region_psgc       = b.region_psgc
    FROM found
    JOIN admin_boundaries b ON b.psgc_code = found.code
   WHERE s.job_id = $1 AND s.row_num = found.row_num`;

// $4 = dataset id.
const SQL_APPLY_UPDATES = `
  UPDATE facilities f
     SET dataset_id        = $4,
         category_code     = s.category_code,
         name              = COALESCE(s.name, f.name),
         address           = COALESCE(s.address, f.address),
         status            = COALESCE(s.status, f.status),
         capacity          = COALESCE(s.capacity, f.capacity),
         attributes        = f.attributes || COALESCE(s.attributes, '{}'::jsonb),
         geom              = s.geom,
         barangay_psgc     = s.barangay_psgc,
         municipality_psgc = s.municipality_psgc,
         province_psgc     = s.province_psgc,
         region_psgc       = s.region_psgc
    FROM staging_facilities s
   WHERE s.job_id = $1 AND s.row_num BETWEEN $2 AND $3 AND s.resolution = 'update' AND f.id = s.match_id`;

const SQL_INSERT_NEW = `
  INSERT INTO facilities (dataset_id, category_code, name, source, source_id, address, status, capacity, attributes, geom,
                          barangay_psgc, municipality_psgc, province_psgc, region_psgc)
  SELECT $4, category_code, name, source, source_id, address, COALESCE(status, 'operational'), capacity,
         COALESCE(attributes, '{}'::jsonb), geom, barangay_psgc, municipality_psgc, province_psgc, region_psgc
    FROM staging_facilities
   WHERE job_id = $1 AND row_num BETWEEN $2 AND $3 AND resolution = 'insert'
   ORDER BY row_num
  ON CONFLICT (source, source_id) WHERE source_id IS NOT NULL DO NOTHING`;

export async function importFacilities(ctx: ImportContext): Promise<ImportOutcome> {
  const categories = await getCategories();
  if (ctx.options.defaultCategory && !categories.some((c) => c.code === ctx.options.defaultCategory)) {
    throw badRequest(`Unknown default category "${ctx.options.defaultCategory}"`);
  }
  const resolveCategory = buildCategoryResolver(categories);
  const radiusM = await getSetting('data.duplicate_radius_m');
  const similarity = await getSetting('data.duplicate_name_similarity');

  const errors = new IssueLog<RowIssue>();
  const duplicates = new IssueLog<DuplicateIssue>(100);
  const seenSourceKeys = new Map<string, number>();
  let total = 0;
  let valid = 0;
  let fixed = 0;
  let batch: StagedRow[] = [];

  for await (const rec of readRecords(ctx.filePath, ctx.format, env.GEOJSON_MAX_MB * 1024 * 1024)) {
    total += 1;
    if (total % 5000 === 0) await ctx.onProgress({ phase: 'reading', totalRows: total });
    if (rec.props.__parse_error) {
      errors.push({ row: rec.row, message: 'Line is not valid JSON' });
      continue;
    }
    const result = normalizeFacility(rec, {
      resolveCategory,
      defaultCategory: ctx.options.defaultCategory,
      defaultSource: ctx.defaultSource,
    });
    if (!result.ok) {
      errors.push({ row: rec.row, message: result.error });
      continue;
    }
    const f = result.value;
    if (f.sourceId) {
      const key = `${f.source}|${f.sourceId}`;
      const first = seenSourceKeys.get(key);
      if (first !== undefined) {
        duplicates.push({ row: rec.row, name: f.name, reason: `Same source ID as row ${first}`, duplicateOfRow: first });
        continue;
      }
      seenSourceKeys.set(key, rec.row);
    }
    if (result.fixes.length) fixed += 1;
    valid += 1;
    batch.push({ ...f, row: rec.row });
    if (batch.length >= BATCH_SIZE) {
      await stageBatch(ctx.jobId, batch);
      batch = [];
    }
  }
  if (batch.length) await stageBatch(ctx.jobId, batch);
  await ctx.onProgress({ phase: 'reading', totalRows: total });

  let inserted = 0;
  let updated = 0;
  let spatialDuplicates = 0;
  if (valid > 0) {
    const radiusDeg = radiusM / METERS_PER_DEGREE_MIN;
    const dedupe = ctx.options.duplicateStrategy !== 'insert' && radiusM > 0;
    await analyze('staging_facilities'); // real statistics for the planner (PGlite never analyses by itself)
    const bounds = await pool.query<{ lo: number; hi: number; max_id: number | null }>(
      `SELECT min(row_num) AS lo, max(row_num) AS hi, (SELECT max(id) FROM facilities) AS max_id
         FROM staging_facilities WHERE job_id = $1`,
      [ctx.jobId],
    );
    const { lo, hi } = bounds.rows[0]!;
    const maxIdBefore = bounds.rows[0]!.max_id ?? 0;
    const report = throttle((p: ImportProgress) => ctx.onProgress(p));
    await report(true, { phase: 'saving', done: 0, total: valid });
    for (let from = lo; from <= hi; from += MERGE_SLICE) {
      const to = Math.min(from + MERGE_SLICE - 1, hi);
      const slice = [ctx.jobId, from, to];
      await pool.query(SQL_MATCH_SOURCE, [...slice, maxIdBefore]);
      if (dedupe) {
        await pool.query(SQL_INFILE_DUPLICATES, [...slice, radiusDeg, radiusM, similarity]);
        await pool.query(SQL_EXISTING_DUPLICATES, [...slice, maxIdBefore, radiusDeg, radiusM, similarity]);
      }
      await pool.query(SQL_MARK_INSERTS, slice);
      await pool.query(SQL_LINK_AREAS, slice);
      const done = await withTransaction(async (client) => {
        const upd = await client.query(SQL_APPLY_UPDATES, [...slice, ctx.datasetId]);
        const ins = await client.query(SQL_INSERT_NEW, [...slice, ctx.datasetId]);
        return { updated: upd.rowCount ?? 0, inserted: ins.rowCount ?? 0 };
      });
      updated += done.updated;
      inserted += done.inserted;
      // Row numbers include rejected rows, so the share of the row range done gives the staged rows done.
      await report(to === hi, { phase: 'saving', done: Math.round(((to - lo + 1) / (hi - lo + 1)) * valid), total: valid });
    }
    await ctx.onProgress({ phase: 'finishing' });
    const dupCount = await pool.query<{ n: number }>(
      `SELECT count(*) AS n FROM staging_facilities WHERE job_id = $1 AND resolution = 'duplicate'`,
      [ctx.jobId],
    );
    const dupSample = await pool.query<{ row_num: number; name: string | null; match_id: number | null; dup_of_row: number | null }>(
      `SELECT row_num, name, match_id, dup_of_row FROM staging_facilities
        WHERE job_id = $1 AND resolution = 'duplicate' ORDER BY row_num LIMIT 100`,
      [ctx.jobId],
    );
    if (inserted + updated >= ANALYZE_AFTER_CHANGES) await analyze('facilities');
    spatialDuplicates = dupCount.rows[0]?.n ?? 0;
    for (const d of dupSample.rows) {
      duplicates.push({
        row: d.row_num,
        name: d.name,
        reason: d.match_id
          ? `Within ${radiusM} m of existing facility #${d.match_id} with a similar name`
          : `Within ${radiusM} m of row ${d.dup_of_row} with a similar name`,
        matchId: d.match_id,
        duplicateOfRow: d.dup_of_row,
      });
    }
    // The sample above was capped; keep the true total.
    duplicates.count = duplicates.count - dupSample.rows.length + spatialDuplicates;
  }

  const warnings: string[] = [];
  const unassigned = await pool.query<{ n: number }>(
    'SELECT count(*) AS n FROM facilities WHERE dataset_id = $1 AND barangay_psgc IS NULL',
    [ctx.datasetId],
  );
  const nUnassigned = unassigned.rows[0]?.n ?? 0;
  if (nUnassigned > 0) {
    warnings.push(
      `${nUnassigned.toLocaleString('en-PH')} facilities are not inside any loaded barangay boundary. ` +
        'Load administrative boundaries for this area to include them in area-based analysis.',
    );
  }
  if (fixed > 0) warnings.push(`${fixed.toLocaleString('en-PH')} rows were automatically corrected during cleaning.`);

  return {
    totalRows: total,
    validRows: valid,
    insertedRows: inserted,
    updatedRows: updated,
    duplicateRows: duplicates.count,
    invalidRows: errors.count,
    fixedRows: fixed,
    errors: errors.items,
    duplicates: duplicates.items,
    warnings,
  };
}
