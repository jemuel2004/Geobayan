import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { requireRole } from '../../middleware/auth.js';
import { bumpDataVersion } from '../../utils/cache.js';
import { badRequest, notFound } from '../../utils/http-error.js';
import { bboxParam, boolFromQuery, csvList, numericIdParam, parse, psgcCode } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { getCategoryMap } from '../categories/categories.service.js';
import { inPhilippines } from '../datasets/import/normalize.js';
import { getManualDatasetId, refreshDatasetCount } from '../datasets/datasets.service.js';
import { deleteMedia, imageUpload, storeImage } from '../media/media.service.js';
import { assignFacilityArea, facilitiesInBbox, getFacility, listFacilities, searchFacilities } from './facilities.service.js';

export const STATUSES = ['operational', 'non_operational', 'under_construction', 'unknown'] as const;

export const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  categories: csvList.optional(),
  group: z.string().trim().optional(),
  area: psgcCode.optional(),
  dataset: z.uuid().optional(),
  status: z.enum(STATUSES).optional(),
  verified: boolFromQuery.optional(),
  unassigned: boolFromQuery.optional(),
  unnamed: boolFromQuery.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  sort: z.enum(['name', 'updated', 'category']).default('name'),
});

export const bboxQuerySchema = z.object({
  bbox: bboxParam,
  categories: csvList.optional(),
  limit: z.coerce.number().int().min(1).max(20000).default(10000),
});

export const facilitiesRouter = Router();

facilitiesRouter.get('/', async (req, res) => {
  res.json(await listFacilities(parse(listQuerySchema, req.query), false));
});

facilitiesRouter.get('/geojson', async (req, res) => {
  const q = parse(bboxQuerySchema, req.query);
  res.json(await facilitiesInBbox({ ...q, publicOnly: false }));
});

facilitiesRouter.get('/search', async (req, res) => {
  const q = parse(z.object({ q: z.string().trim().min(2).max(80) }), req.query);
  res.json({ data: await searchFacilities(q.q, false) });
});

facilitiesRouter.get('/:id', async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  res.json({ data: await getFacility(id, false) });
});

const facilityBody = z.object({
  name: z.string().trim().min(2).max(200),
  categoryCode: z.string().trim().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  address: z.string().trim().max(300).nullable().optional(),
  status: z.enum(STATUSES).default('operational'),
  capacity: z.number().int().min(0).nullable().optional(),
  isVerified: z.boolean().default(false),
  attributes: z.record(z.string(), z.unknown()).optional(),
  datasetId: z.uuid().optional(),
});

async function assertCategory(code: string) {
  if (!(await getCategoryMap()).has(code)) throw badRequest(`Unknown category "${code}"`);
}

function assertInPhilippines(lon: number, lat: number) {
  if (!inPhilippines(lon, lat)) throw badRequest('The location is outside the Philippines');
}

facilitiesRouter.post('/', requireRole('planner'), async (req, res) => {
  const body = parse(facilityBody, req.body);
  await assertCategory(body.categoryCode);
  assertInPhilippines(body.lon, body.lat);
  const datasetId = body.datasetId ?? (await getManualDatasetId(req.user!.id));
  const id = await withTransaction(async (client) => {
    const r = await client.query<{ id: number }>(
      `INSERT INTO facilities (dataset_id, category_code, name, source, address, status, capacity, is_verified, attributes, geom)
       VALUES ($1, $2, $3, 'manual', $4, $5, $6, $7, $8, ST_SetSRID(ST_MakePoint($9, $10), 4326))
       RETURNING id`,
      [
        datasetId,
        body.categoryCode,
        body.name,
        body.address ?? null,
        body.status,
        body.capacity ?? null,
        body.isVerified,
        JSON.stringify(body.attributes ?? {}),
        body.lon,
        body.lat,
      ],
    );
    await assignFacilityArea(r.rows[0]!.id, client);
    return r.rows[0]!.id;
  });
  await refreshDatasetCount(datasetId, 'facilities');
  bumpDataVersion();
  await audit(req, 'facility.create', 'facility', id, { name: body.name, category: body.categoryCode });
  res.status(201).json({ data: await getFacility(id, false) });
});

facilitiesRouter.patch('/:id', requireRole('planner'), async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  const body = parse(facilityBody.omit({ datasetId: true }).partial(), req.body);
  const existing = await queryOne<{ lon: number; lat: number }>(
    'SELECT ST_X(geom) AS lon, ST_Y(geom) AS lat FROM facilities WHERE id = $1',
    [id],
  );
  if (!existing) throw notFound('Facility not found');
  if (body.categoryCode) await assertCategory(body.categoryCode);

  const sets: string[] = [];
  const params: unknown[] = [id];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (body.name !== undefined) add('name', body.name);
  if (body.categoryCode !== undefined) add('category_code', body.categoryCode);
  if (body.address !== undefined) add('address', body.address);
  if (body.status !== undefined) add('status', body.status);
  if (body.capacity !== undefined) add('capacity', body.capacity);
  if (body.isVerified !== undefined) add('is_verified', body.isVerified);
  if (body.attributes !== undefined) add('attributes', JSON.stringify(body.attributes));
  const moved = body.lat !== undefined || body.lon !== undefined;
  if (moved) {
    const lon = body.lon ?? existing.lon;
    const lat = body.lat ?? existing.lat;
    assertInPhilippines(lon, lat);
    params.push(lon, lat);
    sets.push(`geom = ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326)`);
  }
  if (!sets.length) throw badRequest('Nothing to update');

  await withTransaction(async (client) => {
    await client.query(`UPDATE facilities SET ${sets.join(', ')} WHERE id = $1`, params);
    if (moved) await assignFacilityArea(id, client);
  });
  bumpDataVersion();
  await audit(req, 'facility.update', 'facility', id, body);
  res.json({ data: await getFacility(id, false) });
});

facilitiesRouter.delete('/:id', requireRole('planner'), async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  const row = await queryOne<{ dataset_id: string | null; name: string | null }>(
    'DELETE FROM facilities WHERE id = $1 RETURNING dataset_id, name',
    [id],
  );
  if (!row) throw notFound('Facility not found');
  if (row.dataset_id) await refreshDatasetCount(row.dataset_id, 'facilities');
  bumpDataVersion();
  await audit(req, 'facility.delete', 'facility', id, { name: row.name });
  res.status(204).end();
});

/**
 * Facility photo (e.g. from a field visit): the browser crops and resizes it (up to 1600 px) before upload.
 * Replacing a photo deletes the old one; the photo is also deleted with its facility (migration 011).
 */
facilitiesRouter.put('/:id/photo', requireRole('planner'), imageUpload.single('file'), async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  if (!req.file) throw badRequest('Choose an image to upload');
  await withTransaction(async (client) => {
    const previous = await client.query<{ photo_id: string | null }>('SELECT photo_id FROM facilities WHERE id = $1 FOR UPDATE', [id]);
    if (!previous.rowCount) throw notFound('Facility not found');
    const mediaId = await storeImage(client, { purpose: 'facility', buffer: req.file!.buffer, userId: req.user!.id, minSide: 200 });
    await client.query('UPDATE facilities SET photo_id = $2 WHERE id = $1', [id, mediaId]);
    await deleteMedia(client, previous.rows[0]?.photo_id);
  });
  await audit(req, 'facility.photo', 'facility', id, { bytes: req.file.size });
  res.json({ data: await getFacility(id, false) });
});

facilitiesRouter.delete('/:id/photo', requireRole('planner'), async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  await withTransaction(async (client) => {
    const previous = await client.query<{ photo_id: string | null }>('SELECT photo_id FROM facilities WHERE id = $1 FOR UPDATE', [id]);
    if (!previous.rowCount) throw notFound('Facility not found');
    await client.query('UPDATE facilities SET photo_id = NULL WHERE id = $1', [id]);
    await deleteMedia(client, previous.rows[0]?.photo_id);
  });
  await audit(req, 'facility.photo_remove', 'facility', id);
  res.json({ data: await getFacility(id, false) });
});

/** Planner action: confirm a facility exists (field validation). */
facilitiesRouter.post('/:id/verify', requireRole('planner'), async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  const r = await query('UPDATE facilities SET is_verified = true WHERE id = $1', [id]);
  if (!r.rowCount) throw notFound('Facility not found');
  bumpDataVersion();
  await audit(req, 'facility.verify', 'facility', id);
  res.json({ data: await getFacility(id, false) });
});
