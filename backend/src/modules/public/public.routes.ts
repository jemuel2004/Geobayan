import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../../db/pool.js';
import { notFoundHandler } from '../../middleware/error-handler.js';
import { downloadLimiter, publicApiLimiter, tileLimiter } from '../../middleware/rate-limit.js';
import { cached, currentDataVersion } from '../../utils/cache.js';
import { HttpError } from '../../utils/http-error.js';
import { sharedAnswer } from '../../utils/shared-answer.js';
import { numericIdParam, parse, psgcCode } from '../../utils/validation.js';
import { nearestQuery } from '../accessibility/accessibility.routes.js';
import { nearestFacilities } from '../accessibility/accessibility.service.js';
import { enrichAreaStats, getAreaStats, getOverview, summarizeAreaStats } from '../analytics/analytics.service.js';
import { getDensity } from '../analytics/density.service.js';
import { createBoundariesRouter } from '../boundaries/boundaries.routes.js';
import { LEVELS } from '../boundaries/boundaries.service.js';
import { getCategories, getGroups } from '../categories/categories.service.js';
import { bboxQuerySchema, listQuerySchema } from '../facilities/facilities.routes.js';
import { facilitiesCsv, facilitiesInBbox, getFacility, listFacilities, searchFacilities } from '../facilities/facilities.service.js';
import { getPublicSettings, getSetting } from '../settings/settings.service.js';
import { createTilesRouter } from '../tiles/tiles.routes.js';
import { CLUSTER_BELOW_ZOOM } from '../tiles/tiles.service.js';

/**
 * Read-only API for the citizen-facing portal. Facilities are visible only
 * when their dataset is published; boundaries and census population are
 * public reference data.
 */
export const publicRouter = Router();

async function portalGate(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!(await getSetting('portal.enabled'))) throw new HttpError(503, 'The public portal is currently unavailable');
  next();
}

publicRouter.use('/tiles', tileLimiter, portalGate, createTilesRouter(true));
publicRouter.use(publicApiLimiter);

publicRouter.get('/config', async (_req, res) => {
  const [settings, demo] = await Promise.all([
    getPublicSettings(),
    queryOne<{ has_demo: boolean }>('SELECT EXISTS (SELECT 1 FROM datasets WHERE is_demo) AS has_demo'),
  ]);
  res.json({
    data: {
      settings,
      // vectorTiles: still asked for by copies of the website that visitors opened before every database had tiles.
      capabilities: { vectorTiles: true, clusterBelowZoom: CLUSTER_BELOW_ZOOM },
      dataVersion: currentDataVersion(),
      hasDemoData: demo?.has_demo ?? false,
    },
  });
});

publicRouter.use(portalGate);

publicRouter.get('/summary', async (_req, res) => {
  const data = await getOverview(true);
  sharedAnswer(res);
  res.json({ data });
});

/** Facilities by type and residents in equal cells over the country (the 3D model). */
publicRouter.get('/density', async (_req, res) => {
  const data = await getDensity();
  sharedAnswer(res, 300);
  res.json({ data });
});

publicRouter.get('/categories', async (_req, res) => {
  const [categories, groups, counts] = await Promise.all([
    getCategories(),
    getGroups(),
    cached(
      'public-category-counts',
      2 * 60_000,
      () =>
        query<{ code: string; n: number }>(
          `SELECT f.category_code AS code, count(*) AS n
             FROM facilities f JOIN datasets d ON d.id = f.dataset_id AND d.is_published
            GROUP BY f.category_code`,
        ),
      60 * 60_000,
    ),
  ]);
  const countMap = new Map(counts.rows.map((r) => [r.code, r.n]));
  sharedAnswer(res);
  res.json({
    groups,
    data: categories
      .filter((c) => c.isActive)
      .map(({ osmTags: _omit, ...c }) => ({ ...c, facilityCount: countMap.get(c.code) ?? 0 })),
  });
});

publicRouter.get('/facilities', async (req, res) => {
  res.json(await listFacilities(parse(listQuerySchema.omit({ dataset: true, unassigned: true, unnamed: true }), req.query), true));
});

/** The facilities of one area as a file for a spreadsheet. */
publicRouter.get('/facilities.csv', downloadLimiter, async (req, res) => {
  const { area } = parse(z.object({ area: psgcCode }), req.query);
  const { place, csv } = await facilitiesCsv(area);
  const name = place.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  sharedAnswer(res, 300);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="geobayan-facilities-${name || area}.csv"`);
  // With the mark in front Excel reads ñ in names right.
  res.send(`\uFEFF${csv}`);
});

publicRouter.get('/facilities/geojson', async (req, res) => {
  const q = parse(bboxQuerySchema, req.query);
  res.json(await facilitiesInBbox({ ...q, publicOnly: true }));
});

publicRouter.get('/facilities/search', async (req, res) => {
  const q = parse(z.object({ q: z.string().trim().min(2).max(80) }), req.query);
  res.json({ data: await searchFacilities(q.q, true) });
});

publicRouter.get('/facilities/:id', async (req, res) => {
  const { id } = parse(numericIdParam, req.params);
  const facility = (await getFacility(id, true)) as Record<string, unknown>;
  // Internal provenance fields are not needed by citizens.
  delete facility.datasetId;
  res.json({ data: facility });
});

publicRouter.get('/nearest', async (req, res) => {
  const q = parse(nearestQuery, req.query);
  res.json({ data: await nearestFacilities({ lat: q.lat, lon: q.lng, category: q.category, limit: q.limit, publicOnly: true }) });
});

publicRouter.get('/statistics', async (req, res) => {
  const q = parse(z.object({ level: z.enum(LEVELS).default('region'), parent: psgcCode.optional() }), req.query);
  const rows = enrichAreaStats(await getAreaStats({ ...q, publicOnly: true }), await getCategories());
  sharedAnswer(res);
  res.json({ data: rows, summary: summarizeAreaStats(rows) });
});

publicRouter.get('/datasets', async (_req, res) => {
  const rows = await query(
    `SELECT id, name, description, kind, source_name AS "sourceName", source_url AS "sourceUrl", license, attribution,
            coverage_area AS "coverageArea", record_count AS "recordCount", is_demo AS "isDemo",
            published_at AS "publishedAt", updated_at AS "updatedAt"
       FROM datasets WHERE is_published ORDER BY kind, name`,
  );
  sharedAnswer(res);
  res.json({ data: rows.rows });
});

publicRouter.use('/boundaries', createBoundariesRouter(true));

// A mistyped address is told so here; further on, every address asks for a sign-in.
publicRouter.use(notFoundHandler);
