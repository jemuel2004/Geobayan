'use client';

import { useEffect, useState } from 'react';
import { Select } from '@/components/ui/field';
import { api, useApi } from '@/lib/api';
import { LEVEL_LABEL } from '@/lib/format';
import type { AreaDetail, AreaOption, Level } from '@/lib/types';

const DEPTH: Record<Level, number> = { region: 1, province: 2, municipality: 3, barangay: 4 };
/** What the next box lists, inside an area of this level. */
const WITHIN: Record<Level, string> = { region: 'Province or city', province: 'City or municipality', municipality: 'Barangay', barangay: 'Area' };

function LevelSelect({
  parent,
  value,
  onChange,
  prefix,
  label,
  placeholder,
  onOptions,
}: {
  parent: string | null;
  value: string;
  onChange: (code: string) => void;
  prefix: string;
  label: string;
  placeholder: string;
  onOptions: (options: AreaOption[]) => void;
}) {
  const { data, isLoading } = useApi<{ data: AreaOption[] }>(`${prefix}/boundaries/children${parent ? `?parent=${parent}` : ''}`);
  const options = data?.data ?? [];
  useEffect(() => onOptions(options), [options, onOptions]);
  if (!isLoading && parent && options.length === 0) return null;
  const grouped = options.some((o) => o.level !== options[0]?.level);
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={isLoading} aria-label={label} className="w-full sm:w-auto sm:min-w-44 sm:max-w-72">
      <option value="">{isLoading ? 'Loading…' : placeholder}</option>
      {options.map((o) => (
        <option key={o.psgcCode} value={o.psgcCode}>
          {o.name}
          {grouped ? ` (${LEVEL_LABEL[o.level]})` : ''}
        </option>
      ))}
    </Select>
  );
}

/**
 * Cascading PSGC area picker (Region > Province/HUC > City/Municipality > Barangay).
 * The value is the code of the deepest selected area ('' = whole country).
 */
export function AreaPicker({
  value,
  onChange,
  scope = 'admin',
  maxLevel = 'municipality',
  nationalLabel = 'All regions',
}: {
  value: string;
  onChange: (code: string) => void;
  scope?: 'admin' | 'public';
  maxLevel?: Level;
  nationalLabel?: string;
}) {
  const prefix = scope === 'public' ? '/public' : '';
  const [chain, setChain] = useState<string[]>([]);
  const [levels, setLevels] = useState<Record<string, Level>>({});

  // Sync the chain when the value is set from outside (e.g. a map click).
  useEffect(() => {
    if ((chain[chain.length - 1] ?? '') === value) return;
    if (!value) {
      setChain([]);
      return;
    }
    let cancelled = false;
    api<{ data: AreaDetail }>(`${prefix}/boundaries/${value}`)
      .then(({ data: a }) => {
        if (cancelled) return;
        const path = [a.regionPsgc, a.provincePsgc, a.municipalityPsgc, a.psgcCode].filter((c, i, arr): c is string => Boolean(c) && arr.indexOf(c) === i);
        setChain(path.slice(0, path.indexOf(a.psgcCode) + 1));
        setLevels((l) => ({ ...l, [a.psgcCode]: a.level }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefix]);

  const select = (depth: number, code: string) => {
    const next = [...chain.slice(0, depth), ...(code ? [code] : [])];
    setChain(next);
    onChange(next[next.length - 1] ?? '');
  };

  const rememberLevels = (options: AreaOption[]) => {
    if (!options.length) return;
    setLevels((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const o of options) {
        if (next[o.psgcCode] !== o.level) {
          next[o.psgcCode] = o.level;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const selects = [];
  for (let depth = 0; depth < 4; depth += 1) {
    const parent = depth === 0 ? null : chain[depth - 1];
    if (depth > 0 && !parent) break;
    const parentLevel = parent ? levels[parent] : undefined;
    if (parent && (!parentLevel || DEPTH[parentLevel] >= DEPTH[maxLevel])) break;
    selects.push(
      <LevelSelect
        key={`${depth}:${parent ?? 'root'}`}
        parent={parent ?? null}
        value={chain[depth] ?? ''}
        onChange={(code) => select(depth, code)}
        prefix={prefix}
        label={parentLevel ? WITHIN[parentLevel] : 'Region'}
        placeholder={depth === 0 ? nationalLabel : `All of ${parentLevel ? LEVEL_LABEL[parentLevel].toLowerCase() : 'area'}`}
        onOptions={rememberLevels}
      />,
    );
  }

  return <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{selects}</div>;
}
