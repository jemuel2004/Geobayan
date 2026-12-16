import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../utils/http-error.js';
import { csvList, parse, psgcCode } from '../../utils/validation.js';
import { facilityTile } from './tiles.service.js';

const tileParams = z.object({
  z: z.coerce.number().int().min(0).max(22),
  x: z.coerce.number().int().min(0),
  y: z.coerce.number().int().min(0),
});
const tileQuery = z.object({
  categories: csvList.optional(),
  points: z.coerce.number().int().min(0).max(1).optional(),
  area: psgcCode.optional(),
});

/** Facilities as vector tiles; the public portal mounts the same router with publicOnly = true. */
export function createTilesRouter(publicOnly: boolean): Router {
  const router = Router();

  router.get('/facilities/:z/:x/:y.pbf', async (req, res) => {
    const { z: zoom, x, y } = parse(tileParams, req.params);
    if (x >= 2 ** zoom || y >= 2 ** zoom) throw new HttpError(400, 'Tile coordinates out of range');
    const { categories, points, area } = parse(tileQuery, req.query);
    const tile = await facilityTile({ zoom, x, y, categories, points: points === 1, area, publicOnly });
    res.setHeader('Content-Type', 'application/vnd.mapbox-vector-tile');
    res.setHeader('Cache-Control', publicOnly ? 'public, max-age=300' : 'private, max-age=60');
    res.send(tile);
  });

  return router;
}
