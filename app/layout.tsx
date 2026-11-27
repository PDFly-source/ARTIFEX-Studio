import type { Metadata, Viewport } from 'next';
import './globals.css';
import {withBasePath} from '@/lib/basePath';
import {THEME_BOOTSTRAP_SCRIPT} from '@/lib/preferences/localPrefs';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#03071D' },
    { media: '(prefers-color-scheme: light)', color: '#F5F7FC' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'ARTIFEX Studio — Create. Preview. Organize. Own.',
  description: 'ARTIFEX Studio is an offline-first HTML artifact workspace. Create. Preview. Organize. Own.',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'ARTIFEX' },
  icons: {
    icon: [{ url: withBasePath('/icon.svg'), type: 'image/svg+xml' }],
    shortcut: [{ url: withBasePath('/icon.svg'), type: 'image/svg+xml' }],
    apple: [{ url: withBasePath('/icon.svg'), type: 'image/svg+xml' }],
  },
  manifest: withBasePath('/manifest.webmanifest'),
  openGraph: {
    title: 'ARTIFEX Studio — Create. Preview. Organize. Own.',
    description: 'Create. Preview. Organize. Own. An offline-first HTML artifact workspace.',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'ARTIFEX Studio — Create. Preview. Organize. Own.',
    description: 'Create. Preview. Organize. Own. An offline-first HTML artifact workspace.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" data-accent="indigo" suppressHydrationWarning>
      <body className="min-h-screen antialiased selection:bg-[var(--accent-primary)]/25 selection:text-[var(--text-primary)]" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
