import { createHash } from 'node:crypto';
import multer from 'multer';
import { pool, type Queryable } from '../../db/pool.js';
import { badRequest } from '../../utils/http-error.js';
import { inspectImage } from './image-info.js';

export { inspectImage } from './image-info.js';

export type MediaPurpose = 'avatar' | 'logo' | 'facility';

/** Largest accepted upload (the browser resizes first: 1024 px for profile pictures and logos, 1600 px for
 *  facility photos, usually well under 1 MB). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** In-memory upload of a single image (the bytes go straight into the database). */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

/** Validates and stores an image; returns its id. */
export async function storeImage(
  db: Queryable,
  opts: { purpose: MediaPurpose; buffer: Buffer; userId: string | null; minSide: number },
): Promise<string> {
  const info = inspectImage(opts.buffer);
  if (Math.min(info.width, info.height) < opts.minSide) {
    throw badRequest(`The image is too small (${info.width} × ${info.height}). Use at least ${opts.minSide} × ${opts.minSide} pixels.`);
  }
  const sha256 = createHash('sha256').update(opts.buffer).digest('hex');
  const r = await db.query<{ id: string }>(
    `INSERT INTO media (purpose, content_type, width, height, byte_size, sha256, data, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [opts.purpose, info.contentType, info.width, info.height, opts.buffer.length, sha256, opts.buffer, opts.userId],
  );
  return r.rows[0]!.id;
}

export async function deleteMedia(db: Queryable, id: string | null | undefined): Promise<void> {
  if (id) await db.query('DELETE FROM media WHERE id = $1', [id]);
}

export async function getMedia(id: string) {
  const r = await pool.query<{ content_type: string; data: Buffer; sha256: string; byte_size: number }>(
    'SELECT content_type, data, sha256, byte_size FROM media WHERE id = $1',
    [id],
  );
  return r.rows[0] ?? null;
}
