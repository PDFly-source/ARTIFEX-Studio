import type {NextConfig} from 'next';
import {BASE_PATH} from './lib/basePath';

/**
 * GitHub Pages project-site deployment.
 *
 * The app is hosted at https://<owner>.github.io/<repo>/ so every asset and
 * route must live under the repository sub-path. `basePath` is applied
 * automatically for Next.js assets (`/_next/...`), and `lib/basePath.ts`
 * exposes the same value to hand-written references (service worker,
 * manifest, icons).
 *
 * Production builds always use the repository sub-path; local `next dev`
 * stays at the server root so development keeps working without it.
 */
const basePath = BASE_PATH;

const nextConfig: NextConfig = {
  // Static HTML export — GitHub Pages serves static files only.
  output: 'export',
  basePath,
  // Emit /path/index.html so GitHub Pages resolves directories correctly.
  trailingSlash: true,
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    // The Next.js image optimizer needs a server; static export cannot use it.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
    ],
  },
  transpilePackages: ['motion'],
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
