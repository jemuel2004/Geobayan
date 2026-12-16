import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { SITE_URL } from '@/lib/site';
import { THEME_COLOR, THEME_SCRIPT } from '@/lib/theme-script';
import './globals.css';
import { Providers } from './providers';

// Self-hosted at build time by next/font (no runtime requests to Google).
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-heading', display: 'swap' });
const body = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

// The picture of link previews is opengraph-image.jpg beside this file.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'GeoBayan', template: '%s · GeoBayan' },
  description:
    'GIS-based community infrastructure accessibility and spatial decision support system for Philippine local government units.',
  applicationName: 'GeoBayan',
  openGraph: { type: 'website', siteName: 'GeoBayan', locale: 'en_PH' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script sets data-theme before React starts, so React must accept the value it finds.
    // data-scroll-behavior: a new page starts at its top at once; smooth scrolling is for moving within a page.
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
