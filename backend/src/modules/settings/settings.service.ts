import { z } from 'zod';
import { env } from '../../config/env.js';
import { query } from '../../db/pool.js';

export const BASEMAPS = ['streets', 'satellite', 'hybrid', 'terrain', 'light', 'dark'] as const;
/** Who must use two-step sign-in (an authenticator app code after the password): see auth/two-factor.ts. */
export const TWO_FACTOR_POLICIES = ['optional', 'admins', 'everyone'] as const;

/** Validation for every known setting key. Unknown keys cannot be written. */
export const SETTING_SCHEMAS = {
  'portal.enabled': z.boolean(),
  'portal.site_name': z.string().trim().min(1).max(60),
  'portal.tagline': z.string().trim().max(200),
  'portal.announcement': z.string().trim().max(500),
  'branding.logo': z.uuid().nullable(),
  'branding.show_name': z.boolean(),
  'map.default_view': z.object({
    center: z.tuple([z.number().min(110).max(130), z.number().min(0).max(25)]),
    zoom: z.number().min(3).max(18),
  }),
  'map.default_basemap': z.enum(BASEMAPS),
  'analysis.gap_weights': z
    .object({
      distance: z.number().min(0).max(1),
      supply: z.number().min(0).max(1),
      population: z.number().min(0).max(1),
    })
    .refine((w) => w.distance + w.supply + w.population > 0, 'At least one weight must be greater than zero'),
  'analysis.gap_thresholds': z
    .object({ high: z.number().min(0).max(1), moderate: z.number().min(0).max(1) })
    .refine((t) => t.moderate < t.high, 'The moderate threshold must be lower than the high threshold'),
  'analysis.essential_categories': z.array(z.string().min(1)).min(1).max(12),
  'data.duplicate_radius_m': z.number().min(0).max(1000),
  'data.duplicate_name_similarity': z.number().min(0).max(1),
  'data.target_records': z.number().int().min(1),
  'security.max_login_attempts': z.number().int().min(3).max(20),
  'security.password_min_length': z.number().int().min(8).max(64),
  'security.session_hours': z.number().int().min(1).max(720),
  'security.two_factor': z.enum(TWO_FACTOR_POLICIES),
} as const;

export type SettingKey = keyof typeof SETTING_SCHEMAS;

/** JWT_EXPIRES_IN (8h, 7d…) in hours: how long a sign-in lasts until an administrator picks a length in Settings > Security. */
function envSessionHours(): number {
  const m = /^(\d+)\s*([hd])$/i.exec(env.JWT_EXPIRES_IN.trim());
  if (!m) return 8;
  return Math.min(720, Math.max(1, Number(m[1]) * (m[2]!.toLowerCase() === 'd' ? 24 : 1)));
}

/** Keys changed only through dedicated endpoints (e.g. the logo upload), not PUT /settings/:key. */
export const MANAGED_SETTINGS = new Set<string>(['branding.logo']);
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>;

export const SETTING_DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  'portal.enabled': true,
  'portal.site_name': 'GeoBayan',
  'portal.tagline': 'Community infrastructure accessibility for Philippine LGUs',
  'portal.announcement': '',
  'branding.logo': null,
  'branding.show_name': true,
  'map.default_view': { center: [122.0, 12.3], zoom: 5 },
  'map.default_basemap': 'streets',
  'analysis.gap_weights': { distance: 0.45, supply: 0.35, population: 0.2 },
  'analysis.gap_thresholds': { high: 0.6, moderate: 0.35 },
  'analysis.essential_categories': ['hospital', 'health_center', 'school', 'evacuation_center', 'fire_station', 'police'],
  'data.duplicate_radius_m': 30,
  'data.duplicate_name_similarity': 0.6,
  'data.target_records': 100000,
  'security.max_login_attempts': 5,
  'security.password_min_length': 10,
  'security.session_hours': envSessionHours(),
  'security.two_factor': 'optional',
};

let cache: { at: number; values: Map<string, unknown> } | null = null;
const TTL_MS = 30_000;

async function loadAll(): Promise<Map<string, unknown>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.values;
  const rows = await query<{ key: string; value: unknown }>('SELECT key, value FROM system_settings');
  const values = new Map(rows.rows.map((r) => [r.key, r.value]));
  cache = { at: Date.now(), values };
  return values;
}

export function invalidateSettingsCache(): void {
  cache = null;
}

/** Returns the stored value when it is valid, otherwise the built-in default. */
export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const values = await loadAll();
  const parsed = SETTING_SCHEMAS[key].safeParse(values.get(key));
  return (parsed.success ? parsed.data : SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function getPublicSettings(): Promise<Record<string, unknown>> {
  const rows = await query<{ key: string; value: unknown }>('SELECT key, value FROM system_settings WHERE is_public');
  const out: Record<string, unknown> = {};
  for (const r of rows.rows) out[r.key] = r.value;
  return out;
}
