import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import {withBasePath} from '@/lib/basePath';
import {THEME_BOOTSTRAP_SCRIPT} from '@/lib/preferences/localPrefs';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0B1020' },
    { media: '(prefers-color-scheme: light)', color: '#F5F7FC' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'ARTIFEX Studio — Offline HTML Artifact Workspace',
  description:
    'Create. Preview. Organize. Own. An offline-first HTML artifact creation, sandboxed preview, version control, and local library workspace.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ARTIFEX',
  },
  icons: {
    icon: [
      { url: withBasePath('/icon.svg'), type: 'image/svg+xml' },
      { url: withBasePath('/icons/icon-192.png'), sizes: '192x192', type: 'image/png' },
      { url: withBasePath('/icons/icon-512.png'), sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: withBasePath('/apple-touch-icon.png'), sizes: '180x180', type: 'image/png' }],
  },
  manifest: withBasePath('/manifest.webmanifest'),
  openGraph: {
    title: 'ARTIFEX Studio — Offline HTML Artifact Workspace',
    description:
      'Create. Preview. Organize. Own. Offline-first HTML artifact creation, sandboxed preview, version control, and local library workspace.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ARTIFEX Studio — Offline HTML Artifact Workspace',
    description:
      'Create. Preview. Organize. Own. Offline-first HTML artifact creation, sandboxed preview, and local library workspace.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      data-accent="indigo"
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased selection:bg-[var(--accent-primary)]/25 selection:text-[var(--text-primary)]" suppressHydrationWarning>
        {/* Applies the last known theme before first paint to avoid a flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
