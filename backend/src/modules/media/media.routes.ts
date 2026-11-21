import { Router } from 'express';
import { tileLimiter } from '../../middleware/rate-limit.js';
import { notFound } from '../../utils/http-error.js';
import { parse, uuidParam } from '../../utils/validation.js';
import { getMedia } from './media.service.js';

/**
 * Serves stored images by id. Open (no token) so <img> tags can load them:
 * ids are random UUIDs, and a new upload always gets a new id, so responses
 * can be cached forever.
 */
export const mediaRouter = Router();

mediaRouter.get('/:id', tileLimiter, async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const media = await getMedia(id);
  if (!media) throw notFound('Image not found');

  const etag = `"${media.sha256}"`;
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('ETag', etag);
  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }
  res.setHeader('Content-Type', media.content_type);
  res.setHeader('Content-Length', String(media.byte_size));
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(media.data);
});
