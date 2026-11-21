import { env } from '../../../config/env.js';
import { pool } from '../../../db/pool.js';
import { refreshAreaPopulation } from '../../boundaries/boundaries.service.js';
import { analyze } from './slices.js';
import { normalizePopulation, type NormalizedPopulation } from './normalize.js';
import { IssueLog, readRecords } from './readers.js';
import type { DuplicateIssue, ImportContext, ImportOutcome, RowIssue } from './types.js';

const BATCH_SIZE = 2000;

export async function importPopulation(ctx: ImportContext): Promise<ImportOutcome> {
  const errors = new IssueLog<RowIssue>();
  const duplicates = new IssueLog<DuplicateIssue>(100);
  let total = 0;
  let valid = 0;
  let inserted = 0;
  let updated = 0;
  // Keyed by psgc|year so a batch never upserts the same row twice.
  let batch = new Map<string, NormalizedPopulation & { row: number }>();

  const flush = async () => {
    if (!batch.size) return;
    const rows = [...batch.values()];
    batch = new Map();
    const r = await pool.query<{ inserted: boolean }>(
      `INSERT INTO population_stats (psgc_code, year, population, households, source, dataset_id)
       SELECT t.psgc, t.yr, t.pop, t.hh, $5, $6
         FROM unnest($1::text[], $2::int[], $3::int[], $4::int[]) AS t(psgc, yr, pop, hh)
       ON CONFLICT (psgc_code, year) DO UPDATE
         SET population = EXCLUDED.population,
             households = COALESCE(EXCLUDED.households, population_stats.households),
             source     = EXCLUDED.source,
             dataset_id = EXCLUDED.dataset_id
       RETURNING (xmax = 0) AS inserted`,
      [
        rows.map((r) => r.psgcCode),
        rows.map((r) => r.year),
        rows.map((r) => r.population),
        rows.map((r) => r.households),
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
    if (total % 5000 === 0) await ctx.onProgress({ phase: 'reading', totalRows: total });
    if (rec.props.__parse_error) {
      errors.push({ row: rec.row, message: 'Line is not valid JSON' });
      continue;
    }
    const result = normalizePopulation(rec, ctx.options.year);
    if (!result.ok) {
      errors.push({ row: rec.row, message: result.error });
      continue;
    }
    const key = `${result.value.psgcCode}|${result.value.year}`;
    const previous = batch.get(key);
    if (previous) {
      duplicates.push({ row: rec.row, name: result.value.psgcCode, reason: `Same PSGC code and year as row ${previous.row} (last value kept)`, duplicateOfRow: previous.row });
    } else {
      valid += 1;
    }
    batch.set(key, { ...result.value, row: rec.row });
    if (batch.size >= BATCH_SIZE) await flush();
  }
  await flush();
  await ctx.onProgress({ phase: 'reading', totalRows: total });
  await ctx.onProgress({ phase: 'finishing' });

  const warnings: string[] = [];
  const unmatched = await pool.query<{ n: number }>(
    `SELECT count(*) AS n FROM population_stats p
      WHERE p.dataset_id = $1 AND NOT EXISTS (SELECT 1 FROM admin_boundaries b WHERE b.psgc_code = p.psgc_code)`,
    [ctx.datasetId],
  );
  const nUnmatched = unmatched.rows[0]?.n ?? 0;
  if (nUnmatched > 0) {
    warnings.push(
      `${nUnmatched.toLocaleString('en-PH')} PSGC codes have no matching boundary yet. They are stored and will be ` +
        'used once boundaries with the same codes are loaded (check 9- vs 10-digit PSGC formats).',
    );
  }
  await analyze('population_stats');
  await refreshAreaPopulation();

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
