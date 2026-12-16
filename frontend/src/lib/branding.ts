'use client';

import { mediaUrl } from './config';
import { settingValue, usePublicConfig } from './hooks';

/** Logo and site name chosen in Settings > Branding (falls back to the built-in GeoBayan mark). */
export function useBranding() {
  const { data, error, mutate } = usePublicConfig();
  const cfg = data?.data;
  const logoId = settingValue<string | null>(cfg, 'branding.logo', null);
  return {
    // Until the config arrives the logo stays hidden (no flash of the default mark); after a while, and after an
    // error, the default shows (.gb-logo-wait in app/globals.css).
    loaded: Boolean(cfg || error),
    siteName: settingValue(cfg, 'portal.site_name', 'GeoBayan'),
    showName: settingValue(cfg, 'branding.show_name', true),
    logoUrl: logoId ? mediaUrl(logoId) : null,
    /** Re-reads the public config after a branding change. */
    refresh: () => mutate(),
  };
}
