import type { Metadata } from 'next';

/**
 * The website's own public address, for link previews and search engines. Vercel names it during the build; anywhere
 * else set NEXT_PUBLIC_SITE_URL (docker-compose.yml passes FRONTEND_ORIGIN, which may list several: the first counts).
 */
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000')).split(',')[0]!.trim().replace(/\/+$/, '');

/** The pages of the public portal that anyone may find, with what a search result or a link preview says about them. */
export const PUBLIC_PAGES = {
  '/': {
    title: { absolute: 'GeoBayan · Know what’s near, see what’s missing' },
    description: 'Health centers, schools and other public services of every barangay in the Philippines, on a 3D map that anyone can check.',
  },
  '/explore': {
    title: 'Explore map',
    description: 'The Philippines in 3D, from region down to barangay: population, public services and how far the nearest one is.',
  },
  '/statistics': {
    title: 'Statistics',
    description: 'Compare regions, provinces, cities and barangays by population, public services and facilities per 10,000 people.',
  },
  '/data': {
    title: 'Open data',
    description: 'Download the figures and facilities of any place in the Philippines as CSV, or read the same data from the open API.',
  },
  '/about': {
    title: 'About and methodology',
    description: 'How GeoBayan measures who can reach a hospital, a school or a police station: distance, shared supply and the Underserved Index, explained on one real island.',
  },
} satisfies Record<string, Pick<Metadata, 'title' | 'description'>>;

export const publicPage = (path: keyof typeof PUBLIC_PAGES): Metadata => ({ ...PUBLIC_PAGES[path], alternates: { canonical: path } });
