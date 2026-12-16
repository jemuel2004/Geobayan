'use client';

import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useApi } from '@/lib/api';
import { placeName } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import type { AreaOption } from '@/lib/types';

export interface FacilityHit {
  id: number;
  name: string | null;
  categoryName: string;
  municipalityPsgc: string | null;
  municipalityName: string | null;
  lat: number;
  lon: number;
}

export type Hit = { kind: 'area'; key: string; area: AreaOption } | { kind: 'facility'; key: string; facility: FacilityHit };

export const hitName = (hit: Hit) => (hit.kind === 'area' ? placeName(hit.area.name, hit.area.level).name : hit.facility.name ?? 'Unnamed facility');
/** "City · Davao del Sur", "Hospital · Cebu City" */
export const hitDetail = (hit: Hit) => {
  const [kind, inside, level] =
    hit.kind === 'area'
      ? [placeName(hit.area.name, hit.area.level).kind, hit.area.parentName, hit.area.parentLevel]
      : [hit.facility.categoryName, hit.facility.municipalityName, 'municipality'];
  return [kind, inside && placeName(inside, level ?? '').name].filter(Boolean).join(' · ');
};

/**
 * The search field of the public pages: places first, then facilities, as one list that the arrow keys, Enter and
 * Escape move through (an ARIA combobox). Spread `field` on the input and `list` on the results.
 */
export function usePlaceSearch({
  id,
  initial = '',
  limit,
  placesOnly,
  onPick,
  onEnter,
}: {
  id: string;
  initial?: string;
  /** Places, and facilities, shown at most. */
  limit?: number;
  placesOnly?: boolean;
  onPick: (hit: Hit) => void;
  /** Enter without a chosen result; without it the first result is taken. */
  onEnter?: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(Boolean(initial));
  const [active, setActive] = useState(-1);
  const q = useDebounced(text.trim(), 250);
  const searchable = q.length >= 2;
  // After an error the data is still that of the text before: not what was asked for.
  const { data: areas, isValidating: areasLoading, error: noAreas } = useApi<{ data: AreaOption[] }>(searchable ? `/public/boundaries/search?q=${encodeURIComponent(q)}` : null);
  const { data: facilities, isValidating: facilitiesLoading, error: noFacilities } = useApi<{ data: FacilityHit[] }>(
    searchable && !placesOnly ? `/public/facilities/search?q=${encodeURIComponent(q)}` : null,
  );
  const hits = useMemo<Hit[]>(
    () =>
      searchable
        ? [
            ...((!noAreas && areas?.data) || []).slice(0, limit).map((area) => ({ kind: 'area' as const, key: `a-${area.psgcCode}`, area })),
            ...((!placesOnly && !noFacilities && facilities?.data) || []).slice(0, limit).map((facility) => ({ kind: 'facility' as const, key: `f-${facility.id}`, facility })),
          ]
        : [],
    [searchable, areas, noAreas, facilities, noFacilities, limit, placesOnly],
  );
  const upToDate = q === text.trim();
  const busy = (searchable && (areasLoading || facilitiesLoading)) || !upToDate;
  useEffect(() => setActive(-1), [q]);

  const pick = (hit: Hit) => {
    setText('');
    setOpen(false);
    setActive(-1);
    onPick(hit);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && hits.length) {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp' && hits.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? hits.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      const hit = active >= 0 ? hits[active] : undefined;
      e.preventDefault();
      if (hit) pick(hit);
      else if (onEnter) onEnter(text.trim());
      // The phone's Search key: the first result, once the list matches what was typed.
      else if (hits[0] && upToDate) pick(hits[0]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  };

  const showList = open && searchable;
  return {
    text,
    setText,
    hits,
    /** Also while the list still belongs to the previous text. */
    busy,
    error: noAreas ?? noFacilities,
    q,
    showList,
    active,
    setActive,
    pick,
    field: {
      type: 'search',
      enterKeyHint: 'search',
      autoComplete: 'off',
      autoCorrect: 'off',
      spellCheck: false,
      role: 'combobox',
      'aria-expanded': showList,
      'aria-controls': `${id}-results`,
      'aria-autocomplete': 'list',
      'aria-activedescendant': active >= 0 && hits[active] ? `${id}-${hits[active]!.key}` : undefined,
      value: text,
      onChange: (e: { target: { value: string } }) => {
        setText(e.target.value);
        setOpen(true);
      },
      onFocus: () => setOpen(true),
      onBlur: () => setOpen(false),
      onKeyDown,
    } as const,
    list: { id: `${id}-results`, role: 'listbox', 'aria-label': 'Search results' } as const,
    option: (hit: Hit, i: number) =>
      ({
        id: `${id}-${hit.key}`,
        type: 'button',
        role: 'option',
        'aria-selected': i === active,
        tabIndex: -1,
        // Keeps the focus in the field, so the list does not close before the click lands.
        onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
        onMouseEnter: () => setActive(i),
        onClick: () => pick(hit),
      }) as const,
  };
}
