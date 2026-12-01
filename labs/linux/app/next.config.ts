import type { NextConfig } from 'next';

// Cyber Kit: build as static files served under the Kit's address
// (KIT_BASE_PATH, for example /cyber-hax-kit/labs/linux), so the lab can be
// embedded in a HAX Workbench page with iframe-loader.
const basePath = process.env.KIT_BASE_PATH || '';

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  /**
   * v86 uses node:crypto and node:fs/promises internally,
   * which webpack cannot bundle for the browser.
   * We externalize it completely and load libv86.js via a runtime
   * <script> tag in V86Controller instead.
   */
  webpack: (config) => {
    const externals = Array.isArray(config.externals) ? config.externals : [];
    config.externals = [...externals, 'v86'];
    return config;
  },
};

export default nextConfig;
