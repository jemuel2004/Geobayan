import { pool } from '../../../db/pool.js';

/**
 * Big jobs in short statements. The embedded development database (PGlite) runs one statement at a
 * time on one connection, so a single statement over 100,000 rows would hold up every other request
 * (sign-in, maps) for minutes. Working in slices releases the database between slices; each slice
 * statement stays well under a second. On a real PostgreSQL server this costs little and keeps locks short.
 */

// ~1 s per 1,000 facilities when they all need a barangay (each linked row is rewritten in every index).
const ASSIGN_SLICE = 500;
const DELETE_SLICE = 5000;
const STAGING_CLEAR_SLICE = 20_000;

interface AssignOptions {
  /** false = recompute facilities that already have a barangay too (default true: only the missing ones). */
  onlyMissing?: boolean;
  /** Called after each slice; done/total are in facility ids, so done/total is the fraction finished. */
  onProgress?: (done: number, total: number) => Promise<void>;
}

/** Links facilities (all, or one dataset's) to their barangay, one id slice at a time. Returns how many got one. */
export async function assignFacilitiesInSlices(datasetId: string | null, opts: AssignOptions = {}): Promise<number> {
  const onlyMissing = opts.onlyMissing ?? true;
  const r = await pool.query<{ lo: number | null; hi: number | null }>(
    `SELECT min(id) AS lo, max(id) AS hi FROM facilities
      WHERE ($1::uuid IS NULL OR dataset_id = $1::uuid) AND (NOT $2::boolean OR barangay_psgc IS NULL)`,
    [datasetId, onlyMissing],
  );
  const lo = r.rows[0]?.lo;
  const hi = r.rows[0]?.hi;
  if (lo == null || hi == null) return 0;
  let assigned = 0;
  for (let from = lo; from <= hi; from += ASSIGN_SLICE) {
    const to = Math.min(from + ASSIGN_SLICE - 1, hi);
    const res = await pool.query<{ n: number }>('SELECT assign_facility_admin_areas_range($1::uuid, $2, $3, $4) AS n', [
      datasetId,
      from,
      to,
      onlyMissing,
    ]);
    assigned += res.rows[0]?.n ?? 0;
    await opts.onProgress?.(to - lo + 1, hi - lo + 1);
  }
  return assigned;
}

/** Deletes a dataset's facilities or population rows in slices, before the dataset row itself is deleted. */
export async function deleteDatasetRowsInSlices(datasetId: string, table: 'facilities' | 'population_stats'): Promise<number> {
  let deleted = 0;
  for (;;) {
    const r = await pool.query(
      `DELETE FROM ${table} WHERE ctid IN (SELECT ctid FROM ${table} WHERE dataset_id = $1 LIMIT ${DELETE_SLICE})`,
      [datasetId],
    );
    deleted += r.rowCount ?? 0;
    if (!r.rowCount) return deleted;
  }
}

/** Removes an import's staged rows in slices (a big file stages over 100,000 rows). */
export async function clearStagedRows(jobId: string): Promise<void> {
  for (;;) {
    const r = await pool.query(
      `DELETE FROM staging_facilities WHERE ctid IN (SELECT ctid FROM staging_facilities WHERE job_id = $1 LIMIT ${STAGING_CLEAR_SLICE})`,
      [jobId],
    );
    if (!r.rowCount) return;
  }
}

/** Fresh planner statistics: PGlite has no autovacuum, so tables are never analysed on their own. */
export async function analyze(table: 'facilities' | 'staging_facilities' | 'admin_boundaries' | 'population_stats'): Promise<void> {
  await pool.query(`ANALYZE ${table}`);
}

/** Calls `fn` at most once per `ms` (and always when `force` is set), so progress updates stay cheap. */
export function throttle<A extends unknown[]>(fn: (...args: A) => Promise<void>, ms = 1000) {
  let last = 0;
  return async (force: boolean, ...args: A): Promise<void> => {
    const now = Date.now();
    if (!force && now - last < ms) return;
    last = now;
    await fn(...args);
  };
}
