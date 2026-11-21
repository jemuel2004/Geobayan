import type { NextConfig } from 'next';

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
