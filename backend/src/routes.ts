import { Router } from 'express';
import { APP_VERSION } from './config/version.js';
import { capabilities } from './db/capabilities.js';
import { pool } from './db/pool.js';
import { requireAuth, requirePasswordChosen, requireTwoFactorSetUp } from './middleware/auth.js';
import { accessibilityRouter } from './modules/accessibility/accessibility.routes.js';
import { analyticsRouter, populationRouter } from './modules/analytics/analytics.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { createBoundariesRouter } from './modules/boundaries/boundaries.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { datasetsRouter, importJobsRouter } from './modules/datasets/datasets.routes.js';
import { facilitiesRouter } from './modules/facilities/facilities.routes.js';
import { gapsRouter } from './modules/gaps/gaps.routes.js';
import { mediaRouter } from './modules/media/media.routes.js';
import { publicRouter } from './modules/public/public.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { securityRouter } from './modules/security/security.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { createTilesRouter } from './modules/tiles/tiles.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

export function createApiRouter(): Router {
  const api = Router();

  // --- open endpoints ------------------------------------------------------
  api.get('/health', async (_req, res) => {
    let db = 'ok';
    try {
      await pool.query('SELECT 1');
    } catch {
      db = 'unavailable';
    }
    res.status(db === 'ok' ? 200 : 503).json({
      status: db === 'ok' ? 'ok' : 'degraded',
      version: APP_VERSION,
      db,
      postgis: capabilities.postgisVersion,
      vectorTiles: capabilities.vectorTiles,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });
  api.use('/auth', authRouter);
  api.use('/public', publicRouter);
  api.use('/media', mediaRouter); // profile pictures and the logo (random ids, cache forever)

  // --- admin portal (authenticated) ----------------------------------------
  api.use(requireAuth);
  // A temporary password (set by an administrator) opens nothing below until its owner chooses their own.
  api.use(requirePasswordChosen);
  // So does two-step sign-in, when Settings > Security requires it for their role, until it is set up.
  api.use(requireTwoFactorSetUp);
  api.use('/users', usersRouter);
  api.use('/security', securityRouter);
  api.use('/settings', settingsRouter);
  api.use('/audit-logs', auditRouter);
  api.use('/categories', categoriesRouter);
  api.use('/boundaries', createBoundariesRouter(false));
  api.use('/facilities', facilitiesRouter);
  api.use('/tiles', createTilesRouter(false));
  api.use('/datasets', datasetsRouter);
  api.use('/import-jobs', importJobsRouter);
  api.use('/analytics', analyticsRouter);
  api.use('/population', populationRouter);
  api.use('/accessibility', accessibilityRouter);
  api.use('/gaps', gapsRouter);
  api.use('/reports', reportsRouter);

  return api;
}
