'use client';

import clsx from 'clsx';
import { useId } from 'react';
import { useBranding } from '@/lib/branding';

/** GeoBayan mark: a map pin carrying the sun of the Philippine flag. */
export function LogoMark({ className }: { className?: string }) {
  // Unique per instance: a gradient defined inside a hidden (display:none) copy would not paint elsewhere.
  const gradient = `gb-pin-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" className={clsx('shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#36a2ab" />
          <stop offset="1" stopColor="#0d434c" />
        </linearGradient>
      </defs>
      <path d="M32 4c-11 0-20 8.6-20 19.4C12 37.6 32 60 32 60s20-22.4 20-36.6C52 12.6 43 4 32 4z" fill={`url(#${gradient})`} />
      <circle cx="32" cy="23" r="8.5" fill="#ffc21a" />
      <g stroke="#ffc21a" strokeWidth="2.6" strokeLinecap="round">
        <path d="M32 9.5v3.2M32 33.3v3.2M18.5 23h3.2M42.3 23h3.2M22.5 13.5l2.2 2.2M39.3 30.3l2.2 2.2M22.5 32.5l2.2-2.2M39.3 15.7l2.2-2.2" />
      </g>
    </svg>
  );
}

/**
 * Square brand icon: the uploaded logo when there is one (on a white tile when
 * `framed`, so any logo stays visible on dark backgrounds), else the GeoBayan mark.
 */
export function BrandMark({ className, framed = false }: { className?: string; framed?: boolean }) {
  const { logoUrl, loaded } = useBranding();
  if (!logoUrl) return <LogoMark className={clsx(className, !loaded && 'gb-logo-wait')} />;
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden',
        framed && 'rounded-xl bg-white p-1 shadow-sm ring-1 ring-black/5',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- served by the API, already sized */}
      <img src={logoUrl} alt="" className="max-h-full max-w-full object-contain" decoding="async" draggable={false} />
    </span>
  );
}

/**
 * Logo + site name as configured in Settings > Branding. `light` = on a dark
 * background; `name` / `showName` override the saved values (live previews).
 */
export function Logo({
  name,
  showName: showNameOverride,
  light = false,
  className,
}: {
  name?: string;
  showName?: boolean;
  light?: boolean;
  className?: string;
}) {
  const branding = useBranding();
  const { logoUrl, siteName, loaded } = branding;
  const showName = showNameOverride ?? branding.showName;
  const label = name || siteName;
  return (
    <span className={clsx('inline-flex items-center gap-2 transition-opacity duration-300', !loaded && 'gb-logo-wait', className)}>
      {logoUrl ? (
        <span className={clsx('inline-flex h-9 shrink-0 items-center', light && 'rounded-xl bg-white px-1.5 py-1 shadow-sm')}>
          {/* eslint-disable-next-line @next/next/no-img-element -- served by the API, already sized */}
          <img src={logoUrl} alt={showName ? '' : label} className="h-full w-auto max-w-[180px] object-contain" decoding="async" draggable={false} />
        </span>
      ) : (
        <LogoMark className="size-8" />
      )}
      {showName ? (
        <span className={clsx('font-display text-xl font-bold tracking-tight', light ? 'text-white' : 'text-ink')}>
          {label.startsWith('Geo') ? (
            <>
              Geo<span className={light ? 'text-sun-300' : 'text-brand-600'}>{label.slice(3)}</span>
            </>
          ) : (
            label
          )}
        </span>
      ) : logoUrl ? null : (
        <span className="sr-only">{label}</span>
      )}
    </span>
  );
}
