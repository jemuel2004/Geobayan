import { Router } from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import { requireRole } from '../../middleware/auth.js';
import { bumpDataVersion } from '../../utils/cache.js';
import { badRequest } from '../../utils/http-error.js';
import { parse } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { refreshAreaPopulation } from '../boundaries/boundaries.service.js';
import { assignFacilitiesInSlices } from '../datasets/import/slices.js';
import { deleteMedia, imageUpload, storeImage } from '../media/media.service.js';
import { invalidateSettingsCache, MANAGED_SETTINGS, SETTING_SCHEMAS, type SettingKey } from './settings.service.js';

export const settingsRouter = Router();

settingsRouter.get('/', requireRole('viewer'), async (_req, res) => {
  const rows = await query(
    `SELECT key, value, description, is_public AS "isPublic", updated_at AS "updatedAt"
       FROM system_settings ORDER BY key`,
  );
  res.json({ data: rows.rows });
});

const updateBody = z.object({ value: z.unknown() });

const LOGO_DESCRIPTION = 'Custom logo (media id); null = the built-in GeoBayan mark.';

/** Replaces (or, with null, removes) the custom logo inside one transaction. */
async function setLogo(mediaFrom: ((client: PoolClient) => Promise<string>) | null, userId: string): Promise<string | null> {
  const id = await withTransaction(async (client) => {
    const previous = await client.query<{ value: unknown }>(`SELECT value FROM system_settings WHERE key = 'branding.logo' FOR UPDATE`);
    const newId = mediaFrom ? await mediaFrom(client) : null;
    await client.query(
      `INSERT INTO system_settings (key, value, description, is_public, updated_by, updated_at)
       VALUES ('branding.logo', $1, $3, true, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [JSON.stringify(newId), userId, LOGO_DESCRIPTION],
    );
    const old = previous.rows[0]?.value;
    if (typeof old === 'string' && old !== newId) await deleteMedia(client, old);
    return newId;
  });
  invalidateSettingsCache();
  return id;
}

/** Custom logo: PNG/JPG/WebP prepared by the browser (longest side up to 1024 px, transparency kept). */
settingsRouter.put('/branding/logo', requireRole('admin'), imageUpload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) throw badRequest('Choose an image to upload');
  const id = await setLogo((client) => storeImage(client, { purpose: 'logo', buffer: file.buffer, userId: req.user!.id, minSide: 16 }), req.user!.id);
  await audit(req, 'branding.logo', 'setting', 'branding.logo', { mediaId: id, bytes: file.size });
  res.json({ data: { logo: id } });
});

settingsRouter.delete('/branding/logo', requireRole('admin'), async (req, res) => {
  await setLogo(null, req.user!.id);
  await audit(req, 'branding.logo_reset', 'setting', 'branding.logo');
  res.json({ data: { logo: null } });
});

settingsRouter.put('/:key', requireRole('admin'), async (req, res) => {
  const key = String(req.params.key);
  if (!(key in SETTING_SCHEMAS)) throw badRequest(`Unknown setting "${key}"`);
  if (MANAGED_SETTINGS.has(key)) throw badRequest(`"${key}" is changed through its own upload form`);
  const { value } = parse(updateBody, req.body);
  const validated = parse(SETTING_SCHEMAS[key as SettingKey], value);

  const row = await queryOne(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
     RETURNING key, value, description, is_public AS "isPublic", updated_at AS "updatedAt"`,
    [key, JSON.stringify(validated), req.user!.id],
  );
  invalidateSettingsCache();
  bumpDataVersion(); // analysis results depend on weights/thresholds
  await audit(req, 'settings.update', 'setting', key, { value: validated });
  res.json({ data: row });
});

/** Maintenance: recompute derived data after manual database changes. */
settingsRouter.post('/maintenance/:task', requireRole('admin'), async (req, res) => {
  const task = String(req.params.task);
  const started = Date.now();
  let detail: Record<string, unknown> = {};
  if (task === 'reassign-facilities') {
    // In slices, so sign-in and maps keep working while every facility is re-linked. Counts the facilities
    // whose barangay changed (rows that already had the right one are not rewritten).
    detail = { facilitiesChanged: await assignFacilitiesInSlices(null, { onlyMissing: false }) };
  } else if (task === 'rebuild-hierarchy') {
    await query('SELECT rebuild_boundary_hierarchy()');
    await refreshAreaPopulation();
  } else if (task === 'refresh-population') {
    await refreshAreaPopulation();
  } else {
    throw badRequest(`Unknown maintenance task "${task}"`);
  }
  bumpDataVersion();
  await audit(req, `maintenance.${task}`, 'system', null, detail);
  res.json({ ok: true, task, durationMs: Date.now() - started, ...detail });
});
