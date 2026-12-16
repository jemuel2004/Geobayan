import clsx from 'clsx';
import { LoaderCircle, Search } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * The ground under the Explore page, which says that the map is on its way. It is one and the same element from the
 * static page until the map is ready (data-ready, see components/map/map-view.tsx), whatever is drawn over it meanwhile.
 */
export function ExploreGround({ children }: { children: ReactNode }) {
  return (
    <div className="group relative [--peek:calc(min(220px,40svh)+env(safe-area-inset-bottom))]">
      {/* In the part of the map that stays free of the search and the panel; its color is that of the map (lib/map-style.ts). */}
      <div className="absolute inset-x-0 top-0 flex h-svh items-center justify-center bg-[#fbfaf6] pb-[var(--peek)] pt-32 group-has-[[data-ready]]:hidden lg:h-dvh lg:pb-0 lg:pl-[400px] lg:pt-16 dark:bg-[#10282e]">
        <div role="status" className="max-w-[21rem] px-6 text-center">
          <p className="inline-flex items-center gap-2.5 font-display text-xl font-semibold text-ink lg:text-2xl">
            <LoaderCircle className="size-5 animate-spin text-stone-500" aria-hidden />
            Loading the map
          </p>
          <p className="mt-2 text-balance text-base leading-relaxed text-stone-600 lg:text-[17px]">The Philippines in 3D, from region down to barangay, with every public service that is mapped.</p>
        </div>
      </div>
      {children}
    </div>
  );
}

/**
 * Where things are on the Explore page. Phones: the search lies on the map, and the panel slides over both. Desktop:
 * the search is the top of the panel, which stands on the map.
 */
export function ExploreFrame({ search, searchOnTop, map, children }: { search: ReactNode; /** Its results cover the panel too. */ searchOnTop?: boolean; map?: ReactNode; /** The panel. */ children: ReactNode }) {
  return (
    <div className="relative lg:h-dvh lg:overflow-hidden">
      {/* On the map on phones (the results stay above the keyboard), at the top of the panel on desktop. */}
      <div className={clsx('sticky left-0 top-[76px] h-0 lg:absolute lg:left-4 lg:top-20 lg:z-30 lg:h-auto lg:w-[384px] lg:p-4 lg:pb-0', searchOnTop ? 'z-20' : 'z-[5]')}>
        <div className="relative ml-3 mr-[68px] sm:max-w-md lg:m-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-stone-400" aria-hidden />
          {search}
        </div>
      </div>

      {/* Below the fixed header. On phones it stays in place while the panel slides over it. Until the map is ready, the
          ground shows through. */}
      <div className="sticky top-0 h-svh pt-16 [--map-bottom:var(--peek)] lg:absolute lg:inset-0 lg:h-auto lg:[--map-bottom:0px] lg:[--map-left:400px] [&_.gb-map:not([data-ready])]:!bg-transparent">
        {map}
      </div>

      <aside
        aria-label="About this place"
        className="relative z-10 mx-auto -mt-[var(--peek)] flex min-h-[var(--peek)] max-w-xl flex-col rounded-t-3xl bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_-12px_rgb(6_31_36/0.35)] ring-1 ring-stone-200/70 lg:absolute lg:bottom-4 lg:left-4 lg:top-20 lg:mt-0 lg:w-[384px] lg:rounded-2xl lg:pb-0 lg:pt-[76px] lg:shadow-lift"
      >
        <span aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-stone-300 lg:hidden" />
        {children}
      </aside>
    </div>
  );
}

export const SEARCH_PLACEHOLDER = 'Search a place or facility';
export const searchFieldClass =
  'h-12 w-full rounded-xl bg-surface pl-10 pr-11 text-ink shadow-lift outline-none ring-1 ring-stone-200 transition placeholder:text-stone-400 focus:ring-2 focus:ring-brand-500 dark:focus:ring-sun-300 lg:h-11 lg:bg-sand-50 lg:text-sm lg:shadow-none [&::-webkit-search-cancel-button]:hidden';

/** The page as it arrives, before its address has been read: everything is in its place already. */
export function ExploreWaiting() {
  return (
    <ExploreFrame search={<div aria-hidden className={clsx(searchFieldClass, 'flex items-center !text-stone-400')}>{SEARCH_PLACEHOLDER}</div>}>
      <div aria-hidden className="px-5 pt-2 lg:pt-3">
        <div className="h-[30px] w-44 animate-pulse rounded-md bg-sand-200" />
        <div className="mt-3 h-14 animate-pulse rounded-md bg-sand-100" />
      </div>
    </ExploreFrame>
  );
}
