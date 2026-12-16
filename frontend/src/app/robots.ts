import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Search engines may read the public portal. (/api stays open to them: the pages draw their figures from it.) */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/login'] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
