import { Router } from 'express';
import { z } from 'zod';
import { cached } from '../../utils/cache.js';
import { sharedAnswer } from '../../utils/shared-answer.js';
import { csvList, parse, psgcCode } from '../../utils/validation.js';
import { boundaryGeoJson, getAreaDetail, LEVELS, listAreas, listChildren, searchAreas } from './boundaries.service.js';

/** Builds the boundary routes; the public portal mounts the same router with publicOnly = true. */
export function createBoundariesRouter(publicOnly: boolean): Router {
  const router = Router();

  router.get('/children', async (req, res) => {
    const q = parse(z.object({ parent: psgcCode.optional() }), req.query);
    res.json({ data: await listChildren(q.parent) });
  });

  router.get('/list', async (req, res) => {
    const q = parse(z.object({ level: z.enum(LEVELS), parent: psgcCode.optional() }), req.query);
    res.json({ data: await listAreas(q.level, q.parent) });
  });

  router.get('/search', async (req, res) => {
    const q = parse(z.object({ q: z.string().trim().min(2).max(80) }), req.query);
    res.json({ data: await searchAreas(q.q) });
  });

  router.get('/geojson', async (req, res) => {
    const q = parse(
      z.object({ level: z.enum(LEVELS), parent: psgcCode.optional(), categories: csvList.optional() }),
      req.query,
    );
    const key = `boundaries:${publicOnly}:${q.level}:${q.parent ?? ''}:${(q.categories ?? []).join(',')}`;
    // The portal's visitors never wait for a routine refresh of the shapes (see cached).
    const fc = await cached(key, 5 * 60_000, () => boundaryGeoJson({ ...q, publicOnly }), publicOnly ? 6 * 60 * 60_000 : 0);
    if (publicOnly) sharedAnswer(res, 300);
    res.json(fc);
  });

  router.get('/:psgc', async (req, res) => {
    const { psgc } = parse(z.object({ psgc: psgcCode }), req.params);
    res.json({ data: await getAreaDetail(psgc, publicOnly) });
  });

  return router;
}
