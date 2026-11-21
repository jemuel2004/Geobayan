import { Router } from 'express';
import { z } from 'zod';
import { parse, psgcCode } from '../../utils/validation.js';
import { resolveArea } from '../boundaries/boundaries.service.js';
import { buildCoverage, nearestFacilities, resolveCategory, serviceAreas } from './accessibility.service.js';

export const accessibilityRouter = Router();

const coverageQuery = z.object({
  area: psgcCode,
  category: z.string().trim().min(1),
  radius: z.coerce.number().int().min(50).max(200000).optional(),
});

accessibilityRouter.get('/', async (req, res) => {
  const q = parse(coverageQuery, req.query);
  res.json({ data: await buildCoverage(q.area, q.category, q.radius) });
});

accessibilityRouter.get('/service-areas', async (req, res) => {
  const q = parse(coverageQuery, req.query);
  const [area, category] = await Promise.all([resolveArea(q.area), resolveCategory(q.category)]);
  res.json(await serviceAreas(area, category, q.radius ?? category.serviceRadiusM));
});

export const nearestQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  category: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

accessibilityRouter.get('/nearest', async (req, res) => {
  const q = parse(nearestQuery, req.query);
  res.json({ data: await nearestFacilities({ lat: q.lat, lon: q.lng, category: q.category, limit: q.limit, publicOnly: false }) });
});
