import clsx from 'clsx';
import { Building2, MapPin } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { hitDetail, hitName, type usePlaceSearch } from './use-place-search';

/** The list under a search field (see usePlaceSearch). Give it a position with className. */
export function SearchResults({ search, className }: { search: ReturnType<typeof usePlaceSearch>; className?: string }) {
  const { hits, busy, error, q, active, showList, list, option } = search;
  if (!showList) return null;
  return (
    <div
      {...list}
      className={clsx(
        'thin-scroll-light absolute top-full z-30 max-h-[min(20rem,48dvh)] overflow-y-auto rounded-2xl border border-stone-200 bg-surface p-1.5 text-left shadow-lift animate-fade-in',
        className,
      )}
    >
      {hits.map((hit, i) => (
        <button
          key={hit.key}
          {...option(hit, i)}
          className={clsx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left', i === active ? 'bg-brand-50' : 'hover:bg-sand-50')}
        >
          {hit.kind === 'area' ? (
            <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden />
          ) : (
            <Building2 className="size-4 shrink-0 text-stone-400" aria-hidden />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{hitName(hit)}</span>
            <span className="block truncate text-xs text-stone-500">{hitDetail(hit)}</span>
          </span>
        </button>
      ))}
      {!hits.length ? (
        <p className="px-3 py-3 text-sm text-stone-500" role="status">
          {busy ? 'Searching…' : error ? errorMessage(error) : `Nothing on the map matches “${q}”.`}
        </p>
      ) : null}
    </div>
  );
}
