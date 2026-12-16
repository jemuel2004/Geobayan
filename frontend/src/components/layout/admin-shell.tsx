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
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, ViewTransition, type ReactNode } from 'react';
import { LayoutTransition, PageTransition, SIGN_OUT } from '@/components/motion/page-transition';
import { LoadingBlock } from '@/components/ui/feedback';
import { SkipLink } from '@/components/ui/skip-link';
import { ThemeChoices, ThemeToggle } from '@/components/ui/theme-toggle';
import { UserAvatar } from '@/components/ui/user-avatar';
import { AuthSnapshot, hasRole, useAuth } from '@/lib/auth';
import type { Role, User } from '@/lib/types';
import { ChoosePassword } from './choose-password';
import { SetUpTwoFactor } from './set-up-two-factor';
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

/** A small dot on the menu item just clicked, while its page is still on its way (slow connections). */
function PendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={clsx(
        'pointer-events-none absolute right-2 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-sun-300 transition-opacity duration-200',
        pending ? 'animate-pulse opacity-100' : 'opacity-0',
      )}
    />
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, status, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // The person signing out: the portal keeps showing them until the sign-in page has replaced it (see signOut).
  const [leaving, setLeaving] = useState<User | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === 'anonymous' && !leaving) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router, leaving]);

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

  const me = status === 'authenticated' && user ? user : leaving;
  if (!me) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-plane">
        <BrandMark className="size-12 animate-pulse" />
        <LoadingBlock label="Checking your session…" className="min-h-0" />
      </div>
    );
  }
  // A temporary password (set by an administrator) opens nothing until its owner chooses their own.
  if (me.mustChangePassword && !leaving) return <ChoosePassword name={me.fullName} onSignOut={logout} />;
  if (me.mustSetUpTwoFactor && !leaving) return <SetUpTwoFactor name={me.fullName} onSignOut={logout} />;
  const can = (role: Role) => hasRole(me, role);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  // The session ends at once; the portal stays on screen (as `leaving`) until the sign-in page replaces it, so the
  // sidebar can turn back into the sign-in page's panel instead of the screen blanking to "Checking your session…".
  const signOut = () => {
    setLeaving(me);
    setMenuOpen(false);
    logout();
    router.replace('/login', { transitionTypes: [SIGN_OUT] });
  };

  const isActive = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));
  let current: { section: string; item: NavItem } | null = null;
  for (const s of SECTIONS) for (const i of s.items) if (isActive(i.href)) current = { section: s.title, item: i };
  const fullBleed = FULL_BLEED.some((p) => pathname.startsWith(p));

  return (
    // The portal fades in as a whole when arriving from the public portal (page changes inside it animate in
    // app/admin/template.tsx); signing in or out, everything but the sidebar fades while the sidebar morphs.
    <LayoutTransition>
      <div className="flex min-h-dvh bg-plane">
        <SkipLink />
        {/* ------------------------------------------------------------ sidebar */}
        {/* Signing in, the sign-in page's dark panel narrows into this sidebar (same name in login-view.tsx), and the
            sidebar widens back into that panel on sign-out. */}
        <ViewTransition name="gb-panel" share="gb-morph" default="none">
          <aside
            aria-label="Sidebar"
            className={clsx(
              'no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-hidden bg-brand-950 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white transition-[width,transform,visibility] duration-300 lg:translate-x-0',
              collapsed && 'lg:w-20',
              // Closed on a phone or tablet, the drawer is also invisible: its links are then out of the tab order and
              // hidden from screen readers instead of being focusable off screen.
              open ? 'visible translate-x-0 shadow-2xl' : '-translate-x-full max-lg:invisible',
            )}
          >
            <div className={clsx('relative flex h-16 shrink-0 items-center justify-between px-5', collapsed && 'lg:justify-center lg:px-0')}>
              <Link href="/admin" title="Dashboard" className={clsx(collapsed && 'lg:hidden')}>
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
                    <p className={clsx('px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55', collapsed && 'lg:hidden')}>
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
                              onClick={() => setOpen(false)}
                              className={clsx(
                                ROW,
                                'isolate',
                                collapsed && 'lg:justify-center lg:px-0',
                                active ? 'font-semibold text-white' : 'text-white/70 hover:bg-white/[0.06] hover:text-white',
                              )}
                            >
                              {/* The highlight and its sun-colored marker glide to the new item on navigation. */}
                              {active ? (
                                <ViewTransition name="gb-nav-pill" share="gb-pill" default="none">
                                  <span aria-hidden className="absolute inset-0 -z-10 rounded-lg bg-white/10">
                                    <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sun-300" />
                                  </span>
                                </ViewTransition>
                              ) : null}
                              <Icon className={clsx('size-[18px] shrink-0 transition-colors', active ? 'text-sun-300' : 'text-white/55 group-hover:text-white/80')} aria-hidden />
                              <span className={clsx('truncate', collapsed && 'lg:sr-only')}>{item.label}</span>
                              <PendingDot />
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
        </ViewTransition>
        {open ? <div className="fixed inset-0 z-40 bg-brand-950/40 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden /> : null}

        {/* ------------------------------------------------------------- content */}
        <div className={clsx('flex min-w-0 flex-1 flex-col transition-[padding] duration-300', collapsed ? 'lg:pl-20' : 'lg:pl-64')}>
          <header className="gb-vt-admin-header no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-stone-200/70 bg-plane/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" className="-ml-2 grid size-10 place-items-center rounded-lg text-stone-600 hover:bg-sand-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
                <Menu className="size-5" />
              </button>
              {current ? (
                <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
                  <span className="hidden text-stone-500 sm:inline">{current.section}</span>
                  <ChevronRight className="hidden size-3.5 text-stone-300 sm:inline" aria-hidden />
                  <span className="truncate font-semibold text-ink">{current.item.label}</span>
                </nav>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <ThemeToggle className="!rounded-xl !text-stone-500 hover:!text-ink" />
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
                  aria-controls="account-menu"
                  className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-sand-100"
                >
                  <UserAvatar name={me.fullName} avatarId={me.avatarId} className="size-8 text-xs" />
                  <span className="sr-only">
                    Account<span className="md:hidden"> of {me.fullName}</span>:{' '}
                  </span>
                  <span className="hidden text-left leading-tight md:block">
                    <span className="block max-w-36 truncate text-sm font-semibold text-ink">{me.fullName}</span>
                    <span className="block text-[11px] text-stone-500">{ROLE_LABEL[me.role]}</span>
                  </span>
                  <ChevronDown className={clsx('size-4 text-stone-400 transition', menuOpen && 'rotate-180')} aria-hidden />
                </button>
                {menuOpen ? (
                  <div id="account-menu" className="absolute right-0 top-full mt-2 w-72 origin-top-right overflow-hidden rounded-2xl border border-stone-200/80 bg-surface shadow-lift animate-menu-in">
                    <div className="flex items-center gap-3 bg-sand-50 px-4 py-3.5">
                      <UserAvatar name={me.fullName} avatarId={me.avatarId} className="size-11 text-sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{me.fullName}</p>
                        <p className="truncate text-xs text-stone-500">{me.email}</p>
                      </div>
                    </div>
                    <div className="p-1.5">
                      <Link
                        href="/admin/settings/profile"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50"
                      >
                        <UserRound className="size-4 text-stone-400" aria-hidden /> My profile
                      </Link>
                      <Link
                        href={can('admin') ? '/admin/settings/branding' : '/admin/settings/password'}
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50"
                      >
                        <Settings className="size-4 text-stone-400" aria-hidden /> Settings
                      </Link>
                      <Link
                        href="/"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-sand-50"
                      >
                        <Globe className="size-4 text-stone-400" aria-hidden /> Public portal
                      </Link>
                      <div className="px-1.5 py-2">
                        <ThemeChoices className="flex w-full" />
                      </div>
                      <button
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
          <main id="content" tabIndex={-1} className={clsx('print-full flex-1 outline-none', fullBleed ? 'flex flex-col' : 'mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8')}>
            {/* Each page brings its own transition (app/admin/template.tsx, AdminPageTransition below). */}
            <AuthSnapshot user={leaving}>{children}</AuthSnapshot>
          </main>
        </div>
      </div>
    </LayoutTransition>
  );
}

/**
 * The open admin page inside its page transition, for app/admin/template.tsx: React animates a page that enters or
 * leaves only when no DOM element sits above its <ViewTransition> in what changes, so it cannot live in this layout's
 * <main>. One transition per page; the settings sections switch inside their own shell (settings-shell.tsx), and the
 * GIS map keeps filling the window.
 */
export function AdminPageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <PageTransition
      id={pathname.startsWith('/admin/settings') ? '/admin/settings' : pathname}
      className={FULL_BLEED.some((p) => pathname.startsWith(p)) ? 'flex min-h-0 flex-1 flex-col' : undefined}
    >
      {children}
    </PageTransition>
  );
}
