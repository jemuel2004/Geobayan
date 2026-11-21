'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useBranding } from '@/lib/branding';

/** Uses the uploaded logo as the browser-tab icon (restores the default when it is removed). */
export function BrandFavicon() {
  const { logoUrl } = useBranding();
  const pathname = usePathname();

  useEffect(() => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    for (const link of links) {
      if (link.dataset.gbHref === undefined) {
        link.dataset.gbHref = link.getAttribute('href') ?? '';
        link.dataset.gbType = link.getAttribute('type') ?? '';
      }
      if (logoUrl) {
        link.href = logoUrl;
        link.removeAttribute('type'); // the default icon is SVG; uploads are PNG/WebP
      } else {
        link.setAttribute('href', link.dataset.gbHref);
        if (link.dataset.gbType) link.setAttribute('type', link.dataset.gbType);
      }
    }
    if (logoUrl && !links.length) {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.href = logoUrl;
      document.head.appendChild(link);
    }
  }, [logoUrl, pathname]);

  return null;
}
