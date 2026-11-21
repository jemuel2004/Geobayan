import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../../db/pool.js';
import { requireRole } from '../../middleware/auth.js';
import { bumpDataVersion } from '../../utils/cache.js';
import { badRequest, notFound } from '../../utils/http-error.js';
import { parse } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { getCategories, getGroups, invalidateCategoryCache } from './categories.service.js';

export const categoriesRouter = Router();

categoriesRouter.get('/', async (_req, res) => {
  const [categories, groups, counts] = await Promise.all([
    getCategories(),
    getGroups(),
    query<{ code: string; n: number }>('SELECT category_code AS code, count(*) AS n FROM facilities GROUP BY category_code'),
  ]);
  const countMap = new Map(counts.rows.map((r) => [r.code, r.n]));
  res.json({
    groups,
    data: categories.map((c) => ({ ...c, facilityCount: countMap.get(c.code) ?? 0 })),
  });
});

const updateBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).nullable(),
    serviceRadiusM: z.number().int().min(50).max(200000),
    populationPerFacility: z.number().int().positive().nullable(),
    isActive: z.boolean(),
  })
  .partial();

categoriesRouter.patch('/:code', requireRole('admin'), async (req, res) => {
  const code = String(req.params.code);
  const body = parse(updateBody, req.body);
  const sets: string[] = [];
  const params: unknown[] = [code];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (body.name !== undefined) add('name', body.name);
  if (body.description !== undefined) add('description', body.description);
  if (body.serviceRadiusM !== undefined) add('service_radius_m', body.serviceRadiusM);
  if (body.populationPerFacility !== undefined) add('population_per_facility', body.populationPerFacility);
  if (body.isActive !== undefined) add('is_active', body.isActive);
  if (!sets.length) throw badRequest('Nothing to update');

  const row = await queryOne(`UPDATE facility_categories SET ${sets.join(', ')} WHERE code = $1 RETURNING code`, params);
  if (!row) throw notFound('Category not found');
  invalidateCategoryCache();
  bumpDataVersion();
  await audit(req, 'category.update', 'category', code, body);
  const updated = (await getCategories()).find((c) => c.code === code);
  res.json({ data: updated });
});
