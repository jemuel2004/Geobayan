import { env } from '../../../config/env.js';
import { pool } from '../../../db/pool.js';
import { refreshAreaPopulation } from '../../boundaries/boundaries.service.js';
import { normalizeBoundary, type NormalizedBoundary } from './normalize.js';
import { IssueLog, readRecords } from './readers.js';
import { analyze, assignFacilitiesInSlices, throttle } from './slices.js';
import type { DuplicateIssue, ImportContext, ImportOutcome, ImportProgress, RowIssue } from './types.js';

const BATCH_SIZE = 200;

export async function importBoundaries(ctx: ImportContext): Promise<ImportOutcome> {
  const errors = new IssueLog<RowIssue>();
  const duplicates = new IssueLog<DuplicateIssue>(100);
  let total = 0;
  let valid = 0;
  let inserted = 0;
  let updated = 0;
  let batch = new Map<string, NormalizedBoundary & { row: number }>();

  const flush = async () => {
    if (!batch.size) return;
    const rows = [...batch.values()];
    batch = new Map();
    const r = await pool.query<{ inserted: boolean }>(
      `INSERT INTO admin_boundaries
         (psgc_code, name, level, geo_type, parent_psgc, region_psgc, province_psgc, municipality_psgc, geom, source, dataset_id)
       SELECT t.psgc, t.name, t.level, t.geo_type, t.parent, t.region, t.province, t.municipality,
              ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(t.geojson), 4326)), 3)),
              $10, $11
         FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[])
           AS t(psgc, name, level, geo_type, parent, region, province, municipality, geojson)
       ON CONFLICT (psgc_code) DO UPDATE
         SET name              = EXCLUDED.name,
             level             = EXCLUDED.level,
             geo_type          = COALESCE(EXCLUDED.geo_type, admin_boundaries.geo_type),
             parent_psgc       = COALESCE(EXCLUDED.parent_psgc, admin_boundaries.parent_psgc),
             region_psgc       = COALESCE(EXCLUDED.region_psgc, admin_boundaries.region_psgc),
             province_psgc     = COALESCE(EXCLUDED.province_psgc, admin_boundaries.province_psgc),
             municipality_psgc = COALESCE(EXCLUDED.municipality_psgc, admin_boundaries.municipality_psgc),
             geom              = EXCLUDED.geom,
             source            = EXCLUDED.source,
             dataset_id        = EXCLUDED.dataset_id
       RETURNING (xmax = 0) AS inserted`,
      [
        rows.map((r) => r.psgcCode),
        rows.map((r) => r.name),
        rows.map((r) => r.level),
        rows.map((r) => r.geoType),
        rows.map((r) => r.parentPsgc),
        rows.map((r) => r.regionPsgc),
        rows.map((r) => r.provincePsgc),
        rows.map((r) => r.municipalityPsgc),
        rows.map((r) => JSON.stringify(r.geometry)),
        ctx.defaultSource,
        ctx.datasetId,
      ],
    );
    for (const row of r.rows) {
      if (row.inserted) inserted += 1;
      else updated += 1;
    }
  };

  for await (const rec of readRecords(ctx.filePath, ctx.format, env.GEOJSON_MAX_MB * 1024 * 1024)) {
    total += 1;
    if (total % 1000 === 0) await ctx.onProgress({ phase: 'reading', totalRows: total });
    if (rec.props.__parse_error) {
      errors.push({ row: rec.row, message: 'Line is not valid JSON' });
      continue;
    }
    const result = normalizeBoundary(rec, ctx.options.defaultLevel);
    if (!result.ok) {
      errors.push({ row: rec.row, message: result.error });
      continue;
    }
    const previous = batch.get(result.value.psgcCode);
    if (previous) {
      duplicates.push({ row: rec.row, name: result.value.name, reason: `Same PSGC code as row ${previous.row} (last geometry kept)`, duplicateOfRow: previous.row });
    } else {
      valid += 1;
    }
    batch.set(result.value.psgcCode, { ...result.value, row: rec.row });
    if (batch.size >= BATCH_SIZE) await flush();
  }
  await flush();
  await ctx.onProgress({ phase: 'reading', totalRows: total });

  // Derive hierarchy, attach facilities that were waiting for boundaries (in slices, so other requests
  // are not held up), refresh population rollups.
  await ctx.onProgress({ phase: 'linking', done: 0, total: 0 });
  await pool.query('SELECT rebuild_boundary_hierarchy()');
  await analyze('admin_boundaries');
  const report = throttle((p: ImportProgress) => ctx.onProgress(p));
  const linked = await assignFacilitiesInSlices(null, {
    onProgress: (done, all) => report(done === all, { phase: 'linking', done, total: all }),
  });
  await ctx.onProgress({ phase: 'finishing' });
  await refreshAreaPopulation();

  const warnings: string[] = [];
  const orphans = await pool.query<{ n: number }>(
    `SELECT count(*) AS n FROM admin_boundaries
      WHERE dataset_id = $1 AND level <> 'region' AND parent_psgc IS NULL`,
    [ctx.datasetId],
  );
  if ((orphans.rows[0]?.n ?? 0) > 0) {
    const n = Number(orphans.rows[0]!.n);
    warnings.push(`${n} ${n === 1 ? 'area has' : 'areas have'} no parent area. Include parent PSGC codes to enable roll-ups.`);
  }
  if (linked > 0) {
    warnings.push(`${linked.toLocaleString('en-PH')} previously unassigned facilities were matched to barangays.`);
  }

  return {
    totalRows: total,
    validRows: valid,
    insertedRows: inserted,
    updatedRows: updated,
    duplicateRows: duplicates.count,
    invalidRows: errors.count,
    fixedRows: 0,
    errors: errors.items,
    duplicates: duplicates.items,
    warnings,
  };
}
