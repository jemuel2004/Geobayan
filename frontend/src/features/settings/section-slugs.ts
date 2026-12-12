/** URL segments of the settings pages (/admin/settings/<slug>), pre-rendered at build time. */
export const SETTINGS_SLUGS = [
  'profile',
  'password',
  'branding',
  'portal',
  'map',
  'analysis',
  'categories',
  'data-quality',
  'security',
  'maintenance',
] as const;

export type SettingsSlug = (typeof SETTINGS_SLUGS)[number];

export const isSettingsSlug = (v: string): v is SettingsSlug => (SETTINGS_SLUGS as readonly string[]).includes(v);
