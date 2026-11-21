import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { csvList, parse, psgcCode } from '../../utils/validation.js';
import { LEVELS } from '../boundaries/boundaries.service.js';
import { getCategories } from '../categories/categories.service.js';
import { enrichAreaStats, getAreaStats, getOverview, summarizeAreaStats } from './analytics.service.js';

export const analyticsRouter = Router();
export const populationRouter = Router();

analyticsRouter.get('/overview', async (req, res) => {
  const q = parse(z.object({ area: psgcCode.optional() }), req.query);
  const overview = await getOverview(false, q.area);
  const recentImports = await query(
    `SELECT j.id, j.status, j.file_name AS "fileName", j.inserted_rows AS "insertedRows", j.total_rows AS "totalRows",
            j.created_at AS "createdAt", d.id AS "datasetId", d.name AS "datasetName"
       FROM import_jobs j JOIN datasets d ON d.id = j.dataset_id
      ORDER BY j.created_at DESC LIMIT 5`,
  );
  res.json({ data: { ...overview, recentImports: recentImports.rows } });
});

const areaStatsQuery = z.object({
  level: z.enum(LEVELS),
  parent: psgcCode.optional(),
  categories: csvList.optional(),
});

/** Infrastructure distribution: facility counts and density per area. */
analyticsRouter.get('/distribution', async (req, res) => {
  const q = parse(areaStatsQuery, req.query);
  const rows = enrichAreaStats(await getAreaStats({ ...q, publicOnly: false }), await getCategories());
  res.json({ data: rows, summary: summarizeAreaStats(rows) });
});

/** Population vs infrastructure: ratios and planning-threshold shortfalls per area. */
populationRouter.get('/', async (req, res) => {
  const q = parse(areaStatsQuery, req.query);
  const categories = await getCategories();
  const rows = enrichAreaStats(await getAreaStats({ ...q, publicOnly: false }), categories);
  res.json({
    data: rows,
    summary: summarizeAreaStats(rows),
    thresholds: categories
      .filter((c) => c.populationPerFacility)
      .map((c) => ({ code: c.code, name: c.name, populationPerFacility: c.populationPerFacility })),
  });
});
