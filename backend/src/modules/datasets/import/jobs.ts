import { unlink } from 'node:fs/promises';
import { query, queryOne } from '../../../db/pool.js';
import { bumpDataVersion } from '../../../utils/cache.js';
import { refreshDatasetCount } from '../datasets.service.js';
import { importBoundaries } from './boundary-importer.js';
import { importFacilities } from './facility-importer.js';
import { importPopulation } from './population-importer.js';
import type { FileFormat } from './readers.js';
import { clearStagedRows } from './slices.js';
import type { DatasetKind, ImportContext, ImportOptions, ImportOutcome } from './types.js';

const IMPORTERS: Record<DatasetKind, (ctx: ImportContext) => Promise<ImportOutcome>> = {
  facilities: importFacilities,
  population: importPopulation,
  boundaries: importBoundaries,
};

export const JOB_COLUMNS = `id, dataset_id AS "datasetId", file_name AS "fileName", file_format AS "fileFormat",
  file_size AS "fileSize", status, options, total_rows AS "totalRows", valid_rows AS "validRows",
  inserted_rows AS "insertedRows", updated_rows AS "updatedRows", duplicate_rows AS "duplicateRows",
  invalid_rows AS "invalidRows", fixed_rows AS "fixedRows", errors, duplicates, warnings,
  phase, progress_done AS "progressDone", progress_total AS "progressTotal",
  error_message AS "errorMessage", created_at AS "createdAt", started_at AS "startedAt", finished_at AS "finishedAt"`;

// Imports run one at a time, in the order they were uploaded: de-duplication compares against
// existing rows, so concurrent merges could miss each other. Several files may wait in the queue,
// also for the same dataset (batch imports).
let queue: Promise<void> = Promise.resolve();

/**
 * Dataset status from its jobs: importing while any job waits or runs; otherwise ready when it holds
 * records, error when imports ran but loaded nothing, draft when nothing was imported yet.
 */
async function settleDataset(datasetId: string): Promise<void> {
  await query(
    `UPDATE datasets d
        SET status = CASE
          WHEN EXISTS (SELECT 1 FROM import_jobs j WHERE j.dataset_id = d.id AND j.status IN ('queued', 'running')) THEN 'importing'
          WHEN d.record_count > 0 THEN 'ready'
          WHEN EXISTS (SELECT 1 FROM import_jobs j WHERE j.dataset_id = d.id AND (j.status = 'completed' OR j.error_message NOT LIKE 'Cancelled%')) THEN 'error'
          ELSE 'draft' END
      WHERE d.id = $1`,
    [datasetId],
  );
}

/** Cancels a job that has not started yet. Returns false when it is already running or finished. */
export async function cancelJob(jobId: string): Promise<boolean> {
  const row = await queryOne<{ dataset_id: string }>(
    `UPDATE import_jobs SET status = 'failed', error_message = 'Cancelled before it started.', finished_at = now()
      WHERE id = $1 AND status = 'queued'
      RETURNING dataset_id`,
    [jobId],
  );
  if (!row) return false;
  await settleDataset(row.dataset_id);
  return true;
}

export interface EnqueueParams {
  datasetId: string;
  kind: DatasetKind;
  filePath: string;
  fileName: string;
  fileSize: number;
  format: FileFormat;
  options: ImportOptions;
  defaultSource: string;
  userId: string;
}

export async function enqueueImport(p: EnqueueParams): Promise<Record<string, unknown>> {
  const job = await queryOne<{ id: string }>(
    `INSERT INTO import_jobs (dataset_id, file_name, file_format, file_size, options, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${JOB_COLUMNS}`,
    [p.datasetId, p.fileName, p.format, p.fileSize, JSON.stringify(p.options), p.userId],
  );
  await query(`UPDATE datasets SET status = 'importing' WHERE id = $1`, [p.datasetId]);
  const jobId = job!.id;
  queue = queue.then(() => runJob(jobId, p)).catch((err) => console.error('[import] queue error', err));
  return job!;
}

async function runJob(jobId: string, p: EnqueueParams): Promise<void> {
  // Claim the job; a job cancelled while it waited is skipped.
  const claimed = await queryOne(
    `UPDATE import_jobs SET status = 'running', started_at = now(), phase = 'reading', progress_done = 0, progress_total = 0
      WHERE id = $1 AND status = 'queued' RETURNING id`,
    [jobId],
  );
  if (!claimed) {
    await unlink(p.filePath).catch(() => undefined);
    await settleDataset(p.datasetId);
    return;
  }
  try {
    const outcome = await IMPORTERS[p.kind]({
      jobId,
      datasetId: p.datasetId,
      filePath: p.filePath,
      format: p.format,
      options: p.options,
      defaultSource: p.defaultSource,
      onProgress: async (progress) => {
        // A new phase starts from zero unless it says how far it is.
        await query(
          `UPDATE import_jobs
              SET total_rows     = COALESCE($3, total_rows),
                  progress_done  = COALESCE($4, CASE WHEN $2::text <> phase THEN 0 ELSE progress_done END),
                  progress_total = COALESCE($5, CASE WHEN $2::text <> phase THEN 0 ELSE progress_total END),
                  phase          = COALESCE($2, phase)
            WHERE id = $1`,
          [jobId, progress.phase ?? null, progress.totalRows ?? null, progress.done ?? null, progress.total ?? null],
        );
      },
    });
    await query(
      `UPDATE import_jobs
          SET status = 'completed', finished_at = now(),
              total_rows = $2, valid_rows = $3, inserted_rows = $4, updated_rows = $5,
              duplicate_rows = $6, invalid_rows = $7, fixed_rows = $8,
              errors = $9, duplicates = $10, warnings = $11
        WHERE id = $1`,
      [
        jobId,
        outcome.totalRows,
        outcome.validRows,
        outcome.insertedRows,
        outcome.updatedRows,
        outcome.duplicateRows,
        outcome.invalidRows,
        outcome.fixedRows,
        JSON.stringify(outcome.errors),
        JSON.stringify(outcome.duplicates),
        JSON.stringify(outcome.warnings),
      ],
    );
    const recordCount = await refreshDatasetCount(p.datasetId, p.kind);
    const quality = {
      lastImportJobId: jobId,
      lastImportAt: new Date().toISOString(),
      totalRows: outcome.totalRows,
      validRows: outcome.validRows,
      insertedRows: outcome.insertedRows,
      updatedRows: outcome.updatedRows,
      duplicateRows: outcome.duplicateRows,
      invalidRows: outcome.invalidRows,
      fixedRows: outcome.fixedRows,
      validityRate: outcome.totalRows ? outcome.validRows / outcome.totalRows : null,
    };
    await query(`UPDATE datasets SET quality = $2 WHERE id = $1`, [p.datasetId, JSON.stringify({ ...quality, recordCount })]);
    await settleDataset(p.datasetId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[import] job ${jobId} failed:`, message);
    await query(
      `UPDATE import_jobs SET status = 'failed', error_message = $2, finished_at = now() WHERE id = $1`,
      [jobId, message.slice(0, 1000)],
    );
    await settleDataset(p.datasetId);
  } finally {
    await unlink(p.filePath).catch(() => undefined);
    await clearStagedRows(jobId).catch(() => undefined);
    bumpDataVersion();
  }
}

/**
 * Jobs cannot survive a restart (the temp file and in-memory queue are gone). Rows an interrupted import
 * had already saved are kept (imports save slice by slice), so its dataset's record count is refreshed.
 */
export async function recoverInterruptedJobs(): Promise<void> {
  const running = await query<{ dataset_id: string }>(
    `UPDATE import_jobs
        SET status = 'failed', finished_at = now(),
            error_message = 'Interrupted: the server restarted before this import finished. The rows saved before the restart were kept. ' ||
                            'Upload the file again to finish it; with duplicate checking on, rows that are already saved are not added twice.'
      WHERE status = 'running'
      RETURNING dataset_id`,
  );
  const queued = await query<{ dataset_id: string }>(
    `UPDATE import_jobs
        SET status = 'failed', finished_at = now(),
            error_message = 'Interrupted: the server restarted before this import started. Please upload the file again.'
      WHERE status = 'queued'
      RETURNING dataset_id`,
  );
  await query('TRUNCATE staging_facilities');
  const affected = [...new Set([...running.rows, ...queued.rows].map((r) => r.dataset_id))];
  const datasets = await query<{ id: string; kind: DatasetKind }>(
    `SELECT id, kind FROM datasets WHERE status = 'importing' OR id = ANY($1::uuid[])`,
    [affected],
  );
  for (const d of datasets.rows) {
    await refreshDatasetCount(d.id, d.kind);
    await settleDataset(d.id);
  }
  const n = (running.rowCount ?? 0) + (queued.rowCount ?? 0);
  if (n) console.warn(`[import] marked ${n} interrupted import job(s) as failed`);
}
