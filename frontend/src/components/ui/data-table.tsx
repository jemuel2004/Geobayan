'use client';

import clsx from 'clsx';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  /** Value used for sorting; enables sorting when provided. */
  sortValue?: (row: T) => number | string | null | undefined;
  align?: 'left' | 'right';
  className?: string;
  /** With onRowClick: the cell that is also a button, for the keyboard (by default the first one). */
  opens?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  initialSort,
  empty = 'No records',
  maxHeight,
  dense,
  highlightKey,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  empty?: ReactNode;
  maxHeight?: number;
  dense?: boolean;
  highlightKey?: string | number | null;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const opener = onRowClick ? (columns.find((c) => c.opens) ?? columns[0])?.key : undefined;

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * factor;
    });
  }, [rows, sort, columns]);

  const toggle = (key: string) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  // Columns beyond the right edge fade out there, so a number cut in half reads as "there is more". A table that scrolls
  // without a link or a button in it takes the focus itself: the arrow keys then move it.
  const scroller = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<number | null>(null);
  const [focusable, setFocusable] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => {
      const beyond = el.scrollWidth - el.clientWidth;
      setEdge(beyond - el.scrollLeft > 4 ? el.offsetWidth - el.clientWidth : null);
      setFocusable((beyond > 0 || el.scrollHeight > el.clientHeight) && !el.querySelector('a, button, input, select'));
    };
    const watch = new ResizeObserver(check);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    el.addEventListener('scroll', check, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener('scroll', check);
    };
  }, []);

  return (
    <div className="relative">
      <div
        ref={scroller}
        {...(focusable ? { tabIndex: 0, role: 'group', 'aria-label': 'Table, scrolls' } : {})}
        className="thin-scroll-light overflow-auto focus-visible:outline-offset-[-2px]"
        style={maxHeight ? { maxHeight } : undefined}
      >
        <table className="min-w-full text-sm">
          <thead className="sticky top-0 z-10 bg-sand-50/95 backdrop-blur">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={clsx(
                    'border-b border-sand-200 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500',
                    c.align === 'right' ? 'text-right' : 'text-left',
                    c.className,
                  )}
                >
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggle(c.key)} className="-my-2 inline-flex items-center gap-1 py-2 uppercase tracking-wider [text-align:inherit] hover:text-stone-900">
                      {c.header}
                      {sort?.key === c.key ? (
                        sort.dir === 'asc' ? <ArrowUp className="size-3" aria-label="ascending" /> : <ArrowDown className="size-3" aria-label="descending" />
                      ) : null}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-sm text-stone-500">
                  {empty}
                </td>
              </tr>
            ) : (
              sorted.map((row) => {
                const key = rowKey(row);
                const content = (c: Column<T>) => (c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '—'));
                return (
                  <tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={clsx(
                      'border-b border-sand-100 transition-colors last:border-0',
                      onRowClick ? 'cursor-pointer hover:bg-brand-50/60' : 'hover:bg-sand-50/70',
                      highlightKey === key && 'bg-brand-50',
                    )}
                  >
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={clsx(dense ? 'px-4 py-2' : 'px-4 py-3', 'text-stone-700', c.align === 'right' && 'tabular text-right', c.className)}
                      >
                        {c.key === opener ? (
                          // Its click is the row's.
                          <button
                            type="button"
                            aria-pressed={highlightKey === undefined ? undefined : highlightKey === key}
                            className="cursor-pointer rounded-md text-left outline-offset-4 focus-visible:outline-2 focus-visible:outline-brand-400"
                          >
                            {content(c)}
                          </button>
                        ) : (
                          content(c)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div
        aria-hidden
        className={clsx('pointer-events-none absolute inset-y-0 z-20 w-10 bg-linear-to-l from-surface transition-opacity duration-200 print:hidden', edge === null && 'opacity-0')}
        style={{ right: edge ?? 0 }}
      />
    </div>
  );
}
