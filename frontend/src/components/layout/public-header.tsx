'use client';

import clsx from 'clsx';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, ViewTransition } from 'react';
import { useScrolledPast } from '@/components/decor/scroll-progress';
import { ButtonLink } from '@/components/ui/button';
import { ThemeChoices, ThemeToggle } from '@/components/ui/theme-toggle';
import { useAuth } from '@/lib/auth';
import { settingValue, usePublicConfig } from '@/lib/hooks';
import { Logo } from './logo';

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/explore', label: 'Map' },
  { href: '/statistics', label: 'Statistics' },
  { href: '/data', label: 'Open data' },
  { href: '/about', label: 'About' },
];

/** Pages that open on the sea: the header lies on it without a bar of its own until the page scrolls. */
const SEA_TOP = ['/', '/statistics', '/data', '/about'];

export function PublicHeader() {
  const pathname = usePathname();
  const { status } = useAuth();
  const { data } = usePublicConfig();
  const siteName = settingValue(data?.data, 'portal.site_name', 'GeoBayan');
  const scrolled = useScrolledPast(24);
  const [open, setOpen] = useState(false);
  const afloat = SEA_TOP.includes(pathname) && !scrolled && !open;

  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <header
      className={clsx(
        'gb-vt-public-header no-print fixed inset-x-0 top-0 z-50 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] transition-[background-color,border-color,height] duration-300',
        afloat ? 'h-20 border-b border-transparent bg-transparent' : 'h-16 border-b border-sand-200 bg-plane/90 backdrop-blur-md',
      )}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={`${siteName} home`} className="shrink-0">
          <Logo name={siteName} />
        </Link>

        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'relative rounded-md px-3 py-2 text-sm font-semibold transition-colors',
                  active ? 'text-ink' : 'text-stone-600 hover:text-ink',
                )}
              >
                {item.label}
                {/* The underline glides to the new page's item on navigation. */}
                {active ? (
                  <ViewTransition name="gb-public-nav" share="gb-underline" default="none">
                    <span aria-hidden className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand-600 dark:bg-sun-300" />
                  </ViewTransition>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {status === 'authenticated' ? (
            <ButtonLink href="/admin" size="sm" className="pointer-coarse:h-10">
              Dashboard
            </ButtonLink>
          ) : (
            <ButtonLink href="/login" size="sm" variant="secondary" className="pointer-coarse:h-10">
              Sign in
            </ButtonLink>
          )}
          <button
            type="button"
            className="flex size-10 items-center justify-center rounded-lg text-stone-700 hover:bg-ink/[0.07] md:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <nav id="mobile-nav" className="absolute inset-x-0 top-full border-b border-sand-200 bg-surface px-2 pb-3 pt-1 shadow-lift animate-fade-in md:hidden" aria-label="Mobile">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              onClick={() => setOpen(false)}
              className={clsx(
                'block rounded-lg px-4 py-3 text-base font-semibold',
                isActive(item.href) ? 'bg-brand-50 text-brand-800' : 'text-stone-700 hover:bg-sand-50',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

export function PublicFooter() {
  const pathname = usePathname();
  if (pathname.startsWith('/explore')) return null; // full-screen map
  const year = new Date().getFullYear();
  const columns = [
    { title: 'Explore', links: [{ href: '/explore', label: 'Interactive map' }, { href: '/statistics', label: 'Statistics' }] },
    { title: 'Data', links: [{ href: '/data', label: 'Open data' }, { href: '/about', label: 'Methodology' }] },
    { title: 'For LGUs', links: [{ href: '/login', label: 'Sign in' }, { href: '/admin', label: 'Admin portal' }] },
  ];
  return (
    <footer className="no-print bg-brand-950 pb-[env(safe-area-inset-bottom)] text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-14 sm:grid-cols-3 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="col-span-2 sm:col-span-3 md:col-span-1">
          <Logo light />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/60">Mapping community services for every barangay, from open data.</p>
        </div>
        {columns.map((c) => (
          <div key={c.title}>
            <h2 className="text-sm font-semibold text-white">{c.title}</h2>
            <ul className="mt-3 space-y-1">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="inline-block py-1 text-sm text-white/65 transition hover:text-white hover:underline pointer-coarse:py-2">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-x-6 gap-y-3 px-4 py-5 text-xs text-white/60 sm:flex-row sm:items-center sm:px-6">
          <ThemeChoices tone="panel" className="max-sm:self-start sm:order-last" />
          <p>© {year} GeoBayan</p>
          <p className="sm:mr-auto">
            Map data ©{' '}
            <a className="underline-offset-2 hover:text-white hover:underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap contributors
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
