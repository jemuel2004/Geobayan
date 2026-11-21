'use client';

import clsx from 'clsx';
import { ArrowUpRight, LayoutDashboard, LogIn, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { useScrolledPast } from '@/components/decor/scroll-progress';
import { ButtonLink } from '@/components/ui/button';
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

/** Pages that start with a dark hero band: the header is transparent over it. */
const DARK_TOP = ['/', '/statistics', '/data', '/about'];

export function PublicHeader() {
  const pathname = usePathname();
  const { status } = useAuth();
  const { data } = usePublicConfig();
  const siteName = settingValue(data?.data, 'portal.site_name', 'GeoBayan');
  const scrolled = useScrolledPast(24);
  const [open, setOpen] = useState(false);
  const dark = DARK_TOP.includes(pathname) && !scrolled && !open;

  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <header
      className={clsx(
        'no-print fixed inset-x-0 top-0 z-50 transition-all duration-300',
        dark ? 'h-20 bg-transparent' : 'h-16 border-b border-stone-200/70 bg-white/85 shadow-soft backdrop-blur-xl',
      )}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={`${siteName} home`} className="shrink-0">
          <Logo name={siteName} light={dark} />
        </Link>

        <nav
          aria-label="Main"
          className={clsx(
            'hidden items-center gap-1 rounded-full p-1 transition-colors md:flex',
            dark ? 'bg-white/10 ring-1 ring-inset ring-white/15 backdrop-blur-md' : 'bg-sand-100/80 ring-1 ring-inset ring-sand-200',
          )}
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'rounded-full px-4 py-1.5 text-sm font-semibold transition-all',
                isActive(item.href)
                  ? dark
                    ? 'bg-white text-brand-900 shadow-sm'
                    : 'bg-white text-brand-700 shadow-sm'
                  : dark
                    ? 'text-white/75 hover:text-white'
                    : 'text-stone-500 hover:text-ink',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {status === 'authenticated' ? (
            <ButtonLink href="/admin" size="sm" variant={dark ? 'light' : 'primary'} icon={<LayoutDashboard className="size-4" />}>
              <span className="hidden sm:inline">Dashboard</span>
            </ButtonLink>
          ) : (
            <ButtonLink href="/login" size="sm" variant={dark ? 'light' : 'secondary'} icon={<LogIn className="size-4" />}>
              <span className="hidden sm:inline">Sign in</span>
            </ButtonLink>
          )}
          <button
            type="button"
            className={clsx('rounded-xl p-2 md:hidden', dark ? 'text-white hover:bg-white/10' : 'text-stone-600 hover:bg-sand-100')}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label="Toggle navigation"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <nav className="absolute inset-x-4 top-full mt-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-lift animate-fade-in md:hidden" aria-label="Mobile">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'block rounded-xl px-4 py-2.5 text-sm font-semibold',
                isActive(item.href) ? 'bg-brand-50 text-brand-700' : 'text-stone-700 hover:bg-sand-50',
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
    <footer className="no-print relative overflow-hidden bg-brand-950 text-white">
      <TopoLines className="absolute inset-0 h-full w-full text-white/[0.05]" animate={false} />
      <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo light />
          <p className="mt-3 max-w-xs text-sm text-white/60">Mapping community services for every barangay.</p>
        </div>
        {columns.map((c) => (
          <div key={c.title}>
            <p className="text-xs font-semibold uppercase tracking-widest text-sun-300">{c.title}</p>
            <ul className="mt-3 space-y-2">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="group inline-flex items-center gap-1 text-sm text-white/70 transition hover:text-white">
                    {l.label}
                    <ArrowUpRight className="size-3.5 opacity-0 transition group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-5 text-xs text-white/45 sm:flex-row sm:justify-between sm:px-6">
          <p>© {year} GeoBayan</p>
          <p>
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
