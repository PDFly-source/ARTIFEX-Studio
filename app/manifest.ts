import type { MetadataRoute } from 'next';
import { withBasePath } from '@/lib/basePath';

// Static export: the manifest is generated once at build time.
export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: withBasePath('/'),
    name: 'ARTIFEX Studio',
    short_name: 'ARTIFEX',
    description:
      'Offline-first HTML5 Artifact Creation, Preview, Organization and Management Workspace. Create. Preview. Organize. Own.',
    start_url: withBasePath('/'),
    scope: withBasePath('/'),
    display: 'standalone',
    orientation: 'any',
    background_color: '#0B1020',
    theme_color: '#0B1020',
    categories: ['productivity', 'developer', 'utilities'],
    icons: [
      {
        src: withBasePath('/icons/icon-192.png'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/icons/icon-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/icons/icon-maskable-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'New HTML5 artifact',
        short_name: 'New',
        url: withBasePath('/'),
      },
    ],
  };
}
