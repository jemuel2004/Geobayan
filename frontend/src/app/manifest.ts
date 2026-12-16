import type { MetadataRoute } from 'next';
import { PUBLIC_PAGES } from '@/lib/site';
import { THEME_COLOR } from '@/lib/theme-script';

/** Lets a phone keep the portal on its home screen like an app. The icons come from scripts/build-icons.mjs. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'GeoBayan',
    short_name: 'GeoBayan',
    description: PUBLIC_PAGES['/'].description,
    start_url: '/',
    display: 'standalone',
    background_color: THEME_COLOR.light,
    theme_color: THEME_COLOR.light,
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Map', url: '/explore' },
      { name: 'Statistics', url: '/statistics' },
    ],
  };
}
