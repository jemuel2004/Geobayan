'use client';

import clsx from 'clsx';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Settings,
  Target,
  UserCog,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useAuth } from '@/lib/auth';
import type { Role } from '@/lib/types';
import { BrandMark, Logo } from './logo';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  role?: Role;
}

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/admin/map', label: 'GIS map', icon: MapIcon },
    ],
  },
  {
    title: 'Data',
    items: [
      { href: '/admin/datasets', label: 'Datasets', icon: Database },
      { href: '/admin/facilities', label: 'Facilities', icon: MapPin },
    ],
  },
  {
    title: 'Analysis',
    items: [
      { href: '/admin/infrastructure', label: 'Infrastructure', icon: Building2 },
      { href: '/admin/accessibility', label: 'Accessibility', icon: Radar },
      { href: '/admin/gaps', label: 'Gap analysis', icon: Target },
      { href: '/admin/population', label: 'Population', icon: Users },
      { href: '/admin/reports', label: 'Reports', icon: FileText },
    ],
  },
  {
    title: 'Admin',
    items: [
      { href: '/admin/users', label: 'Users', icon: UserCog, role: 'admin' },
      { href: '/admin/settings', label: 'Settings', icon: Settings },
      { href: '/admin/audit', label: 'Audit log', icon: History, role: 'admin' },
    ],
  },
];

/** Every sidebar row: 40px tall, plain icon and label (the current page gets a sun-colored marker). */
const ROW = 'group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors';

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', planner: 'Planner', viewer: 'Viewer' };
const COLLAPSE_KEY = 'gb.sidebar';
/** Pages that draw edge to edge (no page padding). */
const FULL_BLEED = ['/admin/map'];

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, status, logout, can } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      /* storage unavailable: keep expanded */
    }
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  if (status !== 'authenticated' || !user) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-plane">
        <BrandMark className="size-12 animate-pulse" />
        <LoadingBlock label="Checking your session…" className="min-h-0" />
      </div>
    );
  }

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  const signOut = () => {
    logout();
    router.replace('/login');
  };

  const isActive = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));
  let current: { section: string; item: NavItem } | null = null;
  for (const s of SECTIONS) for (const i of s.items) if (isActive(i.href)) current = { section: s.title, item: i };
  const fullBleed = FULL_BLEED.some((p) => pathname.startsWith(p));

  return (
    <div className="flex min-h-dvh bg-plane">
      {/* ------------------------------------------------------------ sidebar */}
      <aside
        className={clsx(
          'no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-hidden bg-brand-950 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white transition-[width,transform,visibility] duration-300 lg:translate-x-0',
          collapsed && 'lg:w-20',
          // Closed on a phone or tablet, the drawer is also invisible: its links are then out of the tab order and
          // hidden from screen readers instead of being focusable off screen.
          open ? 'visible translate-x-0 shadow-2xl' : '-translate-x-full max-lg:invisible',
        )}
      >
        <div className={clsx('relative flex h-16 shrink-0 items-center justify-between px-5', collapsed && 'lg:justify-center lg:px-0')}>
          <Link href="/admin" aria-label="Dashboard" className={clsx(collapsed && 'lg:hidden')}>
            <Logo light />
          </Link>
          <Link href="/admin" aria-label="Dashboard" className={clsx('hidden', collapsed && 'lg:block')}>
            <BrandMark className="size-9" framed />
          </Link>
          <button type="button" className="-mr-2 grid size-10 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="size-5" />
          </button>
        </div>

        <nav className="thin-scroll relative flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-2" aria-label="Admin">
          {SECTIONS.map((section) => {
            const items = section.items.filter((i) => !i.role || can(i.role));
            if (!items.length) return null;
            return (
              <div key={section.title}>
                <p className={clsx('px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45', collapsed && 'lg:hidden')}>
                  {section.title}
                </p>
                <div aria-hidden className={clsx('mx-auto mb-2 hidden h-px w-8 bg-white/10', collapsed && 'lg:block')} />
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const active = isActive(item.href);
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          title={collapsed ? item.label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={clsx(
                            ROW,
                            collapsed && 'lg:justify-center lg:px-0',
                            active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/[0.06] hover:text-white',
                          )}
                        >
                          {active ? <span aria-hidden className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sun-300" /> : null}
                          <Icon className={clsx('size-[18px] shrink-0', active ? 'text-sun-300' : 'text-white/55 group-hover:text-white/80')} aria-hidden />
                          <span className={clsx('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="relative shrink-0 border-t border-white/10 p-3">
          <Link
            href="/"
            title={collapsed ? 'Public portal' : undefined}
            className={clsx(ROW, 'text-white/70 hover:bg-white/[0.06] hover:text-white', collapsed && 'lg:justify-center lg:px-0')}
          >
            <Globe className="size-[18px] shrink-0 text-white/55 group-hover:text-white/80" aria-hidden />
            <span className={clsx(collapsed && 'lg:sr-only')}>Public portal</span>
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            className={clsx(ROW, 'mt-0.5 hidden w-full text-white/55 hover:bg-white/[0.06] hover:text-white lg:flex', collapsed && 'lg:justify-center lg:px-0')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : undefined}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px] shrink-0" aria-hidden /> : <PanelLeftClose className="size-[18px] shrink-0" aria-hidden />}
            <span className={clsx(collapsed && 'lg:sr-only')}>Collapse</span>
          </button>
        </div>
      </aside>
      {open ? <div className="fixed inset-0 z-40 bg-brand-950/40 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden /> : null}

      {/* ------------------------------------------------------------- content */}
      <div className={clsx('flex min-w-0 flex-1 flex-col transition-[padding] duration-300', collapsed ? 'lg:pl-20' : 'lg:pl-64')}>
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-stone-200/70 bg-plane/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" className="-ml-2 grid size-10 place-items-center rounded-lg text-stone-600 hover:bg-sand-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu className="size-5" />
            </button>
            {current ? (
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
                <span className="hidden text-stone-400 sm:inline">{current.section}</span>
                <ChevronRight className="hidden size-3.5 text-stone-300 sm:inline" aria-hidden />
                <span className="truncate font-semibold text-ink">{current.item.label}</span>
              </nav>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden size-9 items-center justify-center rounded-xl text-stone-500 transition hover:bg-sand-100 hover:text-ink sm:flex"
              aria-label="Open the public portal"
              title="Public portal"
            >
              <Globe className="size-[18px]" />
            </Link>
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-sand-100"
              >
                <UserAvatar name={user.fullName} avatarId={user.avatarId} className="size-8 text-xs" />
                <span className="hidden text-left leading-tight md:block">
                  <span className="block max-w-36 truncate text-sm font-semibold text-ink">{user.fullName}</span>
                  <span className="block text-[11px] text-stone-500">{ROLE_LABEL[user.role]}</span>
                </span>
                <ChevronDown className={clsx('size-4 text-stone-400 transition', menuOpen && 'rotate-180')} aria-hidden />
              </button>
              {menuOpen ? (
                <div role="menu" className="absolute right-0 top-full mt-2 w-64 overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-lift animate-fade-in">
                  <div className="flex items-center gap-3 bg-sand-50 px-4 py-3.5">
                    <UserAvatar name={user.fullName} avatarId={user.avatarId} className="size-11 text-sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
                      <p className="truncate text-xs text-stone-500">{user.email}</p>
                    </div>
                  </div>
                  <div className="p-1.5">
                    <Link role="menuitem" href="/admin/settings/profile" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50">
                      <UserRound className="size-4 text-stone-400" aria-hidden /> My profile
                    </Link>
                    <Link
                      role="menuitem"
                      href={can('admin') ? '/admin/settings/branding' : '/admin/settings/password'}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50"
                    >
                      <Settings className="size-4 text-stone-400" aria-hidden /> Settings
                    </Link>
                    <Link role="menuitem" href="/" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50">
                      <Globe className="size-4 text-stone-400" aria-hidden /> Public portal
                    </Link>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={signOut}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-coral-600 hover:bg-coral-50"
                    >
                      <LogOut className="size-4" aria-hidden /> Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>
        <main className={clsx('print-full flex-1', fullBleed ? 'flex flex-col' : 'mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8')}>
          {children}
        </main>
      </div>
    </div>
  );
}
