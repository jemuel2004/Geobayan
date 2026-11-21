import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { requireRole, ROLE_RANK } from '../../middleware/auth.js';
import { bumpDataVersion } from '../../utils/cache.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/http-error.js';
import { parse, uuidParam } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { refreshAreaPopulation } from '../boundaries/boundaries.service.js';
import { DATASET_COLUMNS, deleteDatasetBoundaries, getDataset, getDatasetRecords, getDatasetStats } from './datasets.service.js';
import { cancelJob, enqueueImport, JOB_COLUMNS } from './import/jobs.js';
import { deleteDatasetRowsInSlices } from './import/slices.js';
import { detectFormat } from './import/readers.js';
import type { DatasetKind } from './import/types.js';

export const datasetsRouter = Router();
export const importJobsRouter = Router();

const uploadDir = env.UPLOAD_DIR ?? path.join(os.tmpdir(), 'geobayan-uploads');
mkdirSync(uploadDir, { recursive: true });
const upload = multer({ dest: uploadDir, limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 } });

const KINDS = ['facilities', 'boundaries', 'population'] as const;
const FORMATS_BY_KIND: Record<DatasetKind, string[]> = {
  facilities: ['csv', 'geojson', 'ndjson'],
  population: ['csv', 'ndjson'],
  boundaries: ['geojson', 'ndjson'],
};

const listQuery = z.object({
  kind: z.enum(KINDS).optional(),
  q: z.string().trim().optional(),
});

datasetsRouter.get('/', async (req, res) => {
  const q = parse(listQuery, req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  if (q.kind) {
    params.push(q.kind);
    where.push(`d.kind = $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q}%`);
    where.push(`(d.name ILIKE $${params.length} OR d.source_name ILIKE $${params.length})`);
  }
  const rows = await query(
    `SELECT ${DATASET_COLUMNS},
            (SELECT json_build_object('id', j.id, 'status', j.status, 'fileName', j.file_name, 'createdAt', j.created_at,
                                      'totalRows', j.total_rows, 'insertedRows', j.inserted_rows)
               FROM import_jobs j WHERE j.dataset_id = d.id ORDER BY j.created_at DESC LIMIT 1) AS "lastJob"
       FROM datasets d LEFT JOIN users u ON u.id = d.created_by
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY d.created_at DESC`,
    params,
  );
  res.json({ data: rows.rows });
});

const datasetBody = z.object({
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  kind: z.enum(KINDS),
  sourceName: z.string().trim().max(200).nullable().optional(),
  sourceUrl: z.url().max(500).nullable().optional().or(z.literal('').transform(() => null)),
  license: z.string().trim().max(120).nullable().optional(),
  attribution: z.string().trim().max(500).nullable().optional(),
  coverageArea: z.string().trim().max(200).nullable().optional(),
});

datasetsRouter.post('/', requireRole('planner'), async (req, res) => {
  const body = parse(datasetBody, req.body);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO datasets (name, description, kind, source_name, source_url, license, attribution, coverage_area, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      body.name,
      body.description ?? null,
      body.kind,
      body.sourceName ?? null,
      body.sourceUrl ?? null,
      body.license ?? null,
      body.attribution ?? null,
      body.coverageArea ?? null,
      req.user!.id,
    ],
  );
  await audit(req, 'dataset.create', 'dataset', row!.id, { name: body.name, kind: body.kind });
  res.status(201).json({ data: await getDataset(row!.id) });
});

datasetsRouter.get('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const dataset = await getDataset(id);
  const [stats, jobs] = await Promise.all([
    getDatasetStats(id, dataset.kind),
    query(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE dataset_id = $1 ORDER BY created_at DESC LIMIT 20`, [id]),
  ]);
  res.json({ data: { ...dataset, stats, jobs: jobs.rows } });
});

datasetsRouter.get('/:id/records', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const q = parse(
    z.object({ limit: z.coerce.number().int().min(1).max(500).default(50), offset: z.coerce.number().int().min(0).default(0) }),
    req.query,
  );
  const dataset = await getDataset(id);
  res.json({ data: await getDatasetRecords(id, dataset.kind, q.limit, q.offset), total: dataset.recordCount });
});

datasetsRouter.patch('/:id', requireRole('planner'), async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const body = parse(datasetBody.omit({ kind: true }).partial(), req.body);
  await getDataset(id);
  const columns: Record<string, string> = {
    name: 'name',
    description: 'description',
    sourceName: 'source_name',
    sourceUrl: 'source_url',
    license: 'license',
    attribution: 'attribution',
    coverageArea: 'coverage_area',
  };
  const sets: string[] = [];
  const params: unknown[] = [id];
  for (const [key, column] of Object.entries(columns)) {
    const value = (body as Record<string, unknown>)[key];
    if (value !== undefined) {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    }
  }
  if (!sets.length) throw badRequest('Nothing to update');
  await query(`UPDATE datasets SET ${sets.join(', ')} WHERE id = $1`, params);
  await audit(req, 'dataset.update', 'dataset', id, body);
  res.json({ data: await getDataset(id) });
});

async function setPublished(id: string, published: boolean) {
  const dataset = await getDataset(id);
  if (published && dataset.recordCount === 0) throw badRequest('Import data before publishing this dataset');
  if (published && !dataset.sourceName) throw badRequest('Add the data source before publishing (required for attribution)');
  await query(
    `UPDATE datasets SET is_published = $2, published_at = CASE WHEN $2 THEN now() ELSE published_at END WHERE id = $1`,
    [id, published],
  );
  bumpDataVersion();
}

datasetsRouter.post('/:id/publish', requireRole('admin'), async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  await setPublished(id, true);
  await audit(req, 'dataset.publish', 'dataset', id);
  res.json({ data: await getDataset(id) });
});

datasetsRouter.post('/:id/unpublish', requireRole('admin'), async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  await setPublished(id, false);
  await audit(req, 'dataset.unpublish', 'dataset', id);
  res.json({ data: await getDataset(id) });
});

datasetsRouter.delete('/:id', requireRole('planner'), async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const dataset = await getDataset(id);
  if (dataset.isPublished && ROLE_RANK[req.user!.role] < ROLE_RANK.admin) {
    throw forbidden('Only administrators can delete a published dataset');
  }
  if (dataset.status === 'importing') throw conflict('Wait for the running import to finish before deleting');
  // Facilities and population rows go first, in slices, so a large dataset does not hold up other
  // requests (see import/slices.ts); anything left would cascade. Real boundaries are kept (dataset_id
  // set to NULL) because facilities and analyses depend on them; synthetic demo boundaries are
  // removed together with their dataset.
  if (dataset.kind === 'facilities') await deleteDatasetRowsInSlices(id, 'facilities');
  if (dataset.kind === 'population') await deleteDatasetRowsInSlices(id, 'population_stats');
  await withTransaction(async (client) => {
    if (dataset.isDemo && dataset.kind === 'boundaries') await deleteDatasetBoundaries(client, [id]);
    await client.query('DELETE FROM datasets WHERE id = $1', [id]);
  });
  if (dataset.kind === 'population' || (dataset.isDemo && dataset.kind === 'boundaries')) await refreshAreaPopulation();
  bumpDataVersion();
  await audit(req, 'dataset.delete', 'dataset', id, { name: dataset.name, kind: dataset.kind, records: dataset.recordCount });
  res.status(204).end();
});

const importOptions = z.object({
  defaultCategory: z.string().trim().optional().transform((v) => v || null),
  duplicateStrategy: z.enum(['skip', 'insert']).default('skip'),
  source: z.string().trim().max(60).optional().transform((v) => v || null),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  defaultLevel: z.enum(['region', 'province', 'municipality', 'barangay']).optional(),
});

datasetsRouter.post('/:id/imports', requireRole('planner'), upload.single('file'), async (req, res) => {
  const file = req.file;
  try {
    const { id } = parse(uuidParam, req.params);
    if (!file) throw badRequest('Attach the data file in the "file" field');
    // Several files may be queued for the same dataset: the import queue runs them one by one.
    const dataset = await getDataset(id);
    const format = detectFormat(file.originalname);
    if (!format || !FORMATS_BY_KIND[dataset.kind].includes(format)) {
      throw badRequest(
        `Unsupported file type for ${dataset.kind} datasets. Accepted: ${FORMATS_BY_KIND[dataset.kind]
          .map((f) => (f === 'ndjson' ? '.geojsonl/.ndjson' : `.${f}`))
          .join(', ')}`,
      );
    }
    const options = parse(importOptions, req.body ?? {});
    const defaultSource = (options.source ?? dataset.sourceName ?? 'upload').slice(0, 60);
    const job = await enqueueImport({
      datasetId: id,
      kind: dataset.kind,
      filePath: file.path,
      fileName: file.originalname,
      fileSize: file.size,
      format,
      options,
      defaultSource,
      userId: req.user!.id,
    });
    await audit(req, 'dataset.import', 'dataset', id, { file: file.originalname, size: file.size, options });
    res.status(202).json({ data: job });
  } catch (err) {
    if (file) await unlink(file.path).catch(() => undefined);
    throw err;
  }
});

datasetsRouter.get('/:id/imports', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const rows = await query(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE dataset_id = $1 ORDER BY created_at DESC`, [id]);
  res.json({ data: rows.rows });
});

/** Several jobs at once (a batch, by id) or every waiting/running job (`active=true`), without row details. */
const jobListQuery = z.object({
  ids: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []))
    .pipe(z.array(z.uuid()).max(500)),
  active: z.enum(['true', 'false']).optional(),
});

importJobsRouter.get('/', async (req, res) => {
  const q = parse(jobListQuery, req.query);
  if (!q.ids.length && q.active !== 'true') throw badRequest('Pass ids=… or active=true');
  const rows = await query(
    `SELECT j.id, j.dataset_id AS "datasetId", d.name AS "datasetName", d.kind, j.file_name AS "fileName",
            j.file_size AS "fileSize", j.status, j.total_rows AS "totalRows", j.valid_rows AS "validRows",
            j.inserted_rows AS "insertedRows", j.updated_rows AS "updatedRows", j.duplicate_rows AS "duplicateRows",
            j.invalid_rows AS "invalidRows", j.fixed_rows AS "fixedRows", j.error_message AS "errorMessage",
            j.phase, j.progress_done AS "progressDone", j.progress_total AS "progressTotal",
            j.created_at AS "createdAt", j.started_at AS "startedAt", j.finished_at AS "finishedAt"
       FROM import_jobs j JOIN datasets d ON d.id = j.dataset_id
      WHERE ${q.ids.length ? 'j.id = ANY($1::uuid[])' : `j.status IN ('queued', 'running')`}
      ORDER BY j.created_at`,
    q.ids.length ? [q.ids] : [],
  );
  res.json({ data: rows.rows });
});

importJobsRouter.get('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const job = await queryOne(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1`, [id]);
  if (!job) throw notFound('Import job not found');
  res.json({ data: job });
});

/** Cancels a file that is still waiting in the import queue. */
importJobsRouter.post('/:id/cancel', requireRole('planner'), async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const job = await queryOne<{ datasetId: string; fileName: string }>(
    'SELECT dataset_id AS "datasetId", file_name AS "fileName" FROM import_jobs WHERE id = $1',
    [id],
  );
  if (!job) throw notFound('Import job not found');
  if (!(await cancelJob(id))) throw conflict('This import has already started or finished');
  await audit(req, 'dataset.import.cancel', 'dataset', job.datasetId, { file: job.fileName });
  res.json({ data: await queryOne(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1`, [id]) });
});
