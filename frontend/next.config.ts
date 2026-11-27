import type { NextConfig } from 'next';

// On Vercel the API address is compiled into the site: without it every page would call localhost.
if (process.env.VERCEL && !process.env.NEXT_PUBLIC_API_URL) {
  throw new Error(
    'NEXT_PUBLIC_API_URL is not set. In Vercel: Project > Settings > Environment Variables, add your Render API ' +
      'address (e.g. https://geobayan-api.onrender.com, without /api), then redeploy.',
  );
}

const nextConfig: NextConfig = {
  // The Dockerfile sets NEXT_OUTPUT=standalone to produce a self-contained
  // server bundle. Local `npm start` and Vercel use the regular output.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  reactStrictMode: true,
  poweredByHeader: false,
  // Hide the Next.js development badge in the corner of the page.
  devIndicators: false,
};

export default nextConfig;
