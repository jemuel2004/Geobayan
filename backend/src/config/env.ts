import { existsSync } from 'node:fs';
import { z } from 'zod';

// Load .env for local development. In production, configure real environment
// variables on the host (Render, Railway, Fly.io, Docker, systemd ...).
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  // disable | require (verify certificate) | no-verify (TLS without verification)
  DB_SSL: z.enum(['disable', 'require', 'no-verify']).default('disable'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),

  // Comma separated list of frontend origins allowed to call the API (and to send it changes with the sign-in cookie).
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  // 'false', 'true' or a number of proxy hops (needed for correct client IPs behind a load balancer).
  // Behind the Vercel website (which forwards /api and puts the visitor's address first): 'true'.
  TRUST_PROXY: z.string().default('false'),
  // Sign-in cookies only over HTTPS. Default: on in production. Browsers also accept them on http://localhost;
  // set 'false' only for a plain-HTTP server on another address (e.g. a test on the office network).
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),

  UPLOAD_MAX_MB: z.coerce.number().positive().default(200),
  GEOJSON_MAX_MB: z.coerce.number().positive().default(50),
  UPLOAD_DIR: z.string().optional(),

  MIGRATE_ON_START: z
    .string()
    .default('false')
    .transform((v) => ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
export const corsOrigins = env.CORS_ORIGINS.split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);
export const cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction;

if (isProduction && /change-me|changeme|dev-secret/i.test(env.JWT_SECRET)) {
  console.error('Refusing to start: JWT_SECRET still uses a development placeholder value.');
  process.exit(1);
}

export function trustProxySetting(): boolean | number {
  const v = env.TRUST_PROXY.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false' || v === '') return false;
  const n = Number(v);
  return Number.isFinite(n) ? n : false;
}
