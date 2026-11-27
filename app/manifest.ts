import type { MetadataRoute } from 'next';
import { withBasePath } from '@/lib/basePath';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: withBasePath('/'),
    name: 'ARTIFEX Studio',
    short_name: 'ARTIFEX',
    description: 'Create. Preview. Organize. Own. Offline-first HTML artifact workspace.',
    start_url: withBasePath('/'),
    scope: withBasePath('/'),
    display: 'standalone',
    orientation: 'any',
    background_color: '#03071D',
    theme_color: '#03071D',
    categories: ['productivity', 'developer', 'utilities'],
    icons: [
      { src: withBasePath('/icon.svg'), sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    shortcuts: [{ name: 'New HTML5 artifact', short_name: 'New', url: withBasePath('/') }],
  };
}
