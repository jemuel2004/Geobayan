'use client';

import clsx from 'clsx';
import { Check } from 'lucide-react';
import { Checkbox } from '@/components/ui/field';
import type { Group } from '@/lib/types';
import { groupColor, groupIcon, MAX_HIGHLIGHT, toggleHighlight } from './groups';

/**
 * The facility groups as toggles, up to three at once (the colorblind-safe limit for colors on a map): the picked ones
 * are colored, the other facilities can stay on the map in gray.
 */
export function GroupHighlighter({
  groups,
  highlight,
  onHighlight,
  showOthers = true,
  onShowOthers,
}: {
  groups: Group[];
  highlight: (string | null)[];
  onHighlight: (next: (string | null)[]) => void;
  showOthers?: boolean;
  onShowOthers?: (v: boolean) => void;
}) {
  const active = highlight.filter(Boolean).length;
  return (
    <div className="space-y-3">
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-ink">Highlight on map</span>
        <span className="text-xs text-stone-400">
          {active} of {MAX_HIGHLIGHT}
        </span>
      </p>
      <ul className="grid grid-cols-1 gap-1">
        {groups.map((g) => {
          const on = highlight.includes(g.code);
          const disabled = !on && active >= MAX_HIGHLIGHT;
          return (
            <li key={g.code}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onHighlight(toggleHighlight(highlight, g.code))}
                aria-pressed={on}
                className={clsx(
                  'flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition',
                  on ? 'bg-raised font-semibold text-ink shadow-sm ring-1 ring-stone-200' : 'text-stone-600 hover:bg-sand-50',
                  disabled && 'cursor-not-allowed opacity-45',
                )}
              >
                <span
                  className={clsx(
                    'flex size-7 shrink-0 items-center justify-center rounded-lg transition [&_svg]:size-3.5',
                    on ? 'text-white' : 'bg-sand-100 text-stone-500',
                  )}
                  style={on ? { background: groupColor(g.code, highlight) } : undefined}
                >
                  {groupIcon(g.code)}
                </span>
                <span className="flex-1 truncate">{g.name}</span>
                {on ? <Check className="mr-1 size-4 shrink-0 text-stone-500 animate-fade-in" aria-hidden /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {onShowOthers ? (
        <Checkbox label="Show other facilities in gray" checked={showOthers} onChange={(e) => onShowOthers(e.target.checked)} className="pl-1 text-[13px]" />
      ) : null}
    </div>
  );
}
