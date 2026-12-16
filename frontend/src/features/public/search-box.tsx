'use client';

import clsx from 'clsx';
import { Search } from 'lucide-react';
import { useRef } from 'react';
import { SearchResults } from './search-results';
import { usePlaceSearch, type Hit } from './use-place-search';

/** The large search field in the sea at the top of a public page. */
export function SearchBox({
  id,
  label,
  placeholder,
  placesOnly,
  button,
  autoFocus,
  onPick,
  onEnter,
  className,
}: {
  id: string;
  label: string;
  placeholder: string;
  /** Regions down to barangays, without facilities. */
  placesOnly?: boolean;
  button?: string;
  /** For a field that appears because it was asked for. */
  autoFocus?: boolean;
  onPick: (hit: Hit) => void;
  /** What Enter and the button do with the text itself; without it they take the first result. */
  onEnter?: (text: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const search = usePlaceSearch({
    id,
    limit: placesOnly ? 8 : 4,
    placesOnly,
    onPick: (hit) => {
      // Closes the phone keyboard, so what was picked is in view.
      input.current?.blur();
      onPick(hit);
    },
    onEnter,
  });
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (onEnter) onEnter(search.text.trim());
        else if (search.hits[0] && !search.busy) search.pick(search.hits[0]);
      }}
      className={clsx(
        'relative flex items-center gap-2 rounded-2xl bg-surface p-1.5 shadow-soft ring-1 ring-ink/10 transition-shadow focus-within:ring-2 focus-within:ring-brand-500 dark:focus-within:ring-sun-300',
        className,
      )}
    >
      <Search className="ml-3 size-5 shrink-0 text-stone-400" aria-hidden />
      <input
        ref={input}
        {...search.field}
        placeholder={placeholder}
        aria-label={label}
        autoFocus={autoFocus}
        className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-stone-400 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {button ? (
        <button type="submit" className="h-12 shrink-0 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-700">
          {button}
        </button>
      ) : null}
      <SearchResults search={search} className="inset-x-0 mt-2" />
    </form>
  );
}
