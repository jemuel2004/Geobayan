'use client';

import clsx from 'clsx';
import { ChevronRight, Settings as SettingsIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, ViewTransition, type ReactNode } from 'react';
import { IconTile } from '@/components/ui/icon-tile';
import { PageHeader } from '@/components/ui/page-header';
import { useAuth } from '@/lib/auth';
import { SETTINGS_SECTIONS } from './sections';

/** Settings area: section navigation on the left (pills on small screens), the open section on the right. */
export function SettingsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { can } = useAuth();
  const sections = SETTINGS_SECTIONS.filter((s) => !s.adminOnly || can('admin'));
  const active = sections.find((s) => pathname.startsWith(`/admin/settings/${s.slug}`));
  const groups = ['Account', 'System'] as const;

  // Phones: bring the open section's pill into view (without scrolling the page).
  const pills = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = pills.current;
    const pill = row?.querySelector<HTMLElement>('[data-active]');
    if (row && pill) row.scrollLeft = pill.offsetLeft - row.clientWidth / 2 + pill.clientWidth / 2;
  }, [active?.slug]);

  return (
    <div>
      <PageHeader title="Settings" description="Your account and how GeoBayan works for your LGU." icon={<SettingsIcon />} />

      {/* minmax(0,1fr): the scrolling pill row must not widen the page on phones */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="min-w-0 lg:sticky lg:top-24">
          {/* Small screens: one scrollable row */}
          <div ref={pills} className="thin-scroll-light -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:hidden">
            {sections.map((s) => {
              const on = s.slug === active?.slug;
              const Icon = s.icon;
              return (
                <Link
                  key={s.slug}
                  href={`/admin/settings/${s.slug}`}
                  data-active={on || undefined}
                  aria-current={on ? 'page' : undefined}
                  className={clsx(
                    'inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition',
                    on ? 'bg-brand-700 text-white shadow-md' : 'bg-surface text-stone-600 ring-1 ring-stone-200 hover:text-ink',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {s.label}
                </Link>
              );
            })}
          </div>

          {/* Large screens: grouped list */}
          <div className="hidden rounded-2xl border border-stone-200/80 bg-surface p-2 shadow-soft lg:block">
            {groups.map((group) => (
              <div key={group} className="pb-1">
                <p className="px-3 pb-1.5 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-stone-400">{group}</p>
                <ul className="space-y-0.5">
                  {sections
                    .filter((s) => s.group === group)
                    .map((s) => {
                      const on = s.slug === active?.slug;
                      const Icon = s.icon;
                      return (
                        <li key={s.slug}>
                          <Link
                            href={`/admin/settings/${s.slug}`}
                            aria-current={on ? 'page' : undefined}
                            className={clsx(
                              'group flex items-center gap-3 rounded-xl px-2.5 py-2 transition',
                              on ? 'bg-brand-50 ring-1 ring-inset ring-brand-100' : 'hover:bg-sand-50',
                            )}
                          >
                            <IconTile icon={<Icon />} accent={s.accent} size="sm" solid={on} />
                            <span className="min-w-0 flex-1">
                              <span className={clsx('block text-sm font-semibold', on ? 'text-brand-800' : 'text-ink')}>{s.label}</span>
                              <span className="block truncate text-xs text-stone-500">{s.description}</span>
                            </span>
                            <ChevronRight
                              className={clsx('size-4 shrink-0 transition', on ? 'text-brand-500' : 'text-stone-300 group-hover:translate-x-0.5 group-hover:text-stone-400')}
                              aria-hidden
                            />
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <section className="min-w-0" aria-labelledby="settings-section-title">
          {/* The highlighted menu item already shows the section's icon, name and description. */}
          {active ? (
            <h2 id="settings-section-title" className="sr-only">
              {active.label}
            </h2>
          ) : null}
          {/* Only the open section changes (globals.css .gb-section-*); the menu beside it stays put. */}
          <ViewTransition key={pathname} enter="gb-section-enter" exit="gb-section-exit" default="none">
            <div>{children}</div>
          </ViewTransition>
        </section>
      </div>
    </div>
  );
}
