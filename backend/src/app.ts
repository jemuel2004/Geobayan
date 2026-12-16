import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { corsOrigins, env, isProduction, trustProxySetting } from './config/env.js';
import { APP_NAME, APP_VERSION } from './config/version.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { originCheck } from './middleware/origin-check.js';
import { createApiRouter } from './routes.js';

/** Published data is for every website: it can only be read, and comes without cookies. */
const forEveryWebsite = cors({ origin: '*', methods: ['GET', 'HEAD'], exposedHeaders: ['Content-Disposition', 'Retry-After'], maxAge: 86_400 });

/** Everything else is for our own. */
const forOurWebsite = cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true); // curl, health checks, server-to-server
    const normalized = origin.replace(/\/$/, '');
    callback(null, corsOrigins.includes('*') || corsOrigins.includes(normalized));
  },
  exposedHeaders: ['Content-Disposition'],
  maxAge: 600,
});

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxySetting());

  // The website forwards /api to this API (frontend/next.config.ts), so the sign-in cookie is first-party; it still
  // loads public images and sends large uploads here directly, so resources must be readable cross-origin. Access
  // control: the session cookie or a Bearer token (requireAuth), CORS and the origin check for changes.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use((req, res, next) => (req.path.startsWith('/api/public/') ? forEveryWebsite : forOurWebsite)(req, res, next));
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  if (env.NODE_ENV !== 'test') app.use(morgan(isProduction ? 'combined' : 'dev'));

  app.get('/', (_req, res) => {
    res.json({ name: APP_NAME, version: APP_VERSION, health: '/api/health' });
  });
  app.use('/api', originCheck, createApiRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
