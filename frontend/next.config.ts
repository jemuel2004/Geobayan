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
    // Never cached by Vercel: API answers depend on who is signed in.
    return [{ source: '/api/:path*', headers: [{ key: 'x-vercel-enable-rewrite-caching', value: '0' }] }];
  },
};

export default nextConfig;
