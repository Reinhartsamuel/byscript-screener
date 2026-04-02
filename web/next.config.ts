import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  // Silence "multiple lockfiles" warning when nested inside the monorepo root
  outputFileTracingRoot: path.join(__dirname, '../'),

  async rewrites() {
    return [
      {
        source: '/api/backend/:path*',
        destination: 'http://localhost:3000/:path*',
      },
    ];
  },
};

export default nextConfig;
