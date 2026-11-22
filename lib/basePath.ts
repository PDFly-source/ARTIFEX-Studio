/**
 * Single source of truth for the deployment sub-path.
 *
 * GitHub Pages project sites are served from https://<owner>.github.io/<repo>/,
 * so anything we reference by hand (service worker, manifest, icons, exports)
 * has to be prefixed. Next.js already prefixes its own `/_next/*` assets from
 * `basePath` in next.config.ts, which imports this module.
 *
 * `NEXT_PUBLIC_BASE_PATH` wins when set (useful for a custom domain or a
 * user-site deployment at the domain root).
 */
const repositoryName = 'ARTIFEX-Studio';

export const BASE_PATH =
  process.env.NEXT_PUBLIC_BASE_PATH ??
  (process.env.NODE_ENV === 'production' ? `/${repositoryName}` : '');

/** Prefix a root-relative path with the deployment base path. */
export function withBasePath(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${normalized}`;
}

/** Absolute path of the service worker scope (used for registration). */
export const SERVICE_WORKER_URL = withBasePath('/sw.js');
export const SERVICE_WORKER_SCOPE = `${BASE_PATH}/`;
