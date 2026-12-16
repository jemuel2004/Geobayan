import type { NextConfig } from 'next';

// On Vercel the API address is compiled into the site: without it every page would call localhost.
if (process.env.VERCEL && !process.env.NEXT_PUBLIC_API_URL) {
  throw new Error(
    'NEXT_PUBLIC_API_URL is not set. In Vercel: Project > Settings > Environment Variables, add your Render API ' +
      'address (e.g. https://geobayan-api.onrender.com, without /api), then redeploy.',
  );
}

// Where the website forwards /api: the backend's address, or API_PROXY_URL when this server reaches the backend
// under another name than browsers do (Docker: http://backend:4000).
const apiTarget = (process.env.API_PROXY_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
// The backend as browsers reach it: large uploads and images go there directly (see lib/config.ts).
const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').origin;
// A map server of the deployment's own; inside an office network it may be a plain http address.
const mapOrigins = [process.env.NEXT_PUBLIC_MAP_STYLE_URL, process.env.NEXT_PUBLIC_RASTER_TILES_URL].flatMap((url) =>
  url && URL.canParse(url) ? [new URL(url).origin] : [],
);
const ownOrigins = [...new Set([apiOrigin, ...mapOrigins])].join(' ');
const isDev = process.env.NODE_ENV === 'development';

/**
 * What a page may load. Scripts, styles and forms: only this website's own (Next.js writes inline scripts into its
 * static pages, hence 'unsafe-inline'). Pictures and data: any https address, because the map's tiles come from other
 * services and every deployment may choose its own.
 */
const contentPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https: ${ownOrigins}`,
  `connect-src 'self' https: ${ownOrigins}${isDev ? ' ws:' : ''}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  // The Dockerfile sets NEXT_OUTPUT=standalone to produce a self-contained
  // server bundle. Local `npm start` and Vercel use the regular output.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  reactStrictMode: true,
  poweredByHeader: false,
  // Hide the Next.js development badge in the corner of the page.
  devIndicators: false,
  // The browser calls the API on the website's own address (/api/...) and the call is forwarded to the backend. The
  // sign-in cookie is then first-party: Safari and Firefox, which block third-party cookies, keep it too.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiTarget}/api/:path*` }];
  },
  async headers() {
    const caching = (value: '0' | '1') => [{ key: 'x-vercel-enable-rewrite-caching', value }];
    return [
      // The API sets its own security headers.
      { source: '/((?!api/).*)', headers: securityHeaders },
      // Other sites may show the public pages in a frame (an LGU's own website, for example), never the sign-in page
      // or the admin portal: a hidden frame could make staff click on something they do not see.
      {
        source: '/:area(login|admin)/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: `${contentPolicy}; frame-ancestors 'none'` },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      // Never cached by Vercel: API answers depend on who is signed in. The public ones are the same for everyone and
      // say themselves for how long they may be reused (backend/src/utils/shared-answer.ts).
      { source: '/api/:path*', headers: caching('0') },
      { source: '/api/public/:path*', headers: caching('1') },
    ];
  },
};

export default nextConfig;
