import type { NextConfig } from 'next';
import path from 'path';

// BACKEND_URL can be set to any URL, e.g.:
//   local dev:  http://localhost:3000   (default)
//   Railway:    https://xxx.railway.app
const BACKEND_URL = process.env.BACKEND_URL ?? 'https://byscript-screener-production.up.railway.app';

const nextConfig: NextConfig = {
  // Silence "multiple lockfiles" warning when nested inside the monorepo root
  outputFileTracingRoot: path.join(__dirname, '../'),

  experimental: {
    serverActions: {
      // Raise the body-size cap for Server Actions (and Next.js request buffering)
      bodySizeLimit: '50mb',
    },
  },

  async rewrites() {
    return [
      {
        source:      '/api/backend/:path*',
        destination: `${BACKEND_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;
