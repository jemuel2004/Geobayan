import { Router } from 'express';
import { z } from 'zod';
import { csvList, parse, psgcCode } from '../../utils/validation.js';
import { computeGaps } from './gaps.service.js';

export const gapsRouter = Router();

const weight = z.coerce.number().min(0).max(1).optional();

gapsRouter.get('/', async (req, res) => {
  const q = parse(
    z.object({
      area: psgcCode,
      categories: csvList.optional(),
      wDistance: weight,
      wSupply: weight,
      wPopulation: weight,
    }),
    req.query,
  );
  const weights: Record<string, number> = {};
  if (q.wDistance !== undefined) weights.distance = q.wDistance;
  if (q.wSupply !== undefined) weights.supply = q.wSupply;
  if (q.wPopulation !== undefined) weights.population = q.wPopulation;
  res.json({ data: await computeGaps({ area: q.area, categories: q.categories, weights }) });
});
