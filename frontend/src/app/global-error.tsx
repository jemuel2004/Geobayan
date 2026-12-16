'use client';

import { useEffect } from 'react';
import { THEME_COLOR } from '@/lib/theme-script';

/** The last net: the layout around every page failed, so this one brings its own styles and follows the device's theme. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en" style={{ colorScheme: 'light dark' }}>
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          font: '17px/1.6 system-ui, sans-serif',
          background: `light-dark(${THEME_COLOR.light}, ${THEME_COLOR.dark})`,
          color: 'light-dark(#17383f, #e8f1ef)',
        }}
      >
        <title>GeoBayan</title>
        <main style={{ maxWidth: 440, padding: 24 }}>
          <h1 style={{ margin: 0, fontSize: 34, lineHeight: 1.1, letterSpacing: '-0.02em' }}>GeoBayan stopped working</h1>
          <p style={{ margin: '14px 0 26px' }}>Something went wrong while opening the site. Trying again usually helps.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ border: 0, borderRadius: 14, padding: '13px 22px', font: 'inherit', fontWeight: 600, background: '#0f6b78', color: '#fff', cursor: 'pointer' }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
