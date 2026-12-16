'use client';

import { Checkbox, Select } from '@/components/ui/field';
import type { Category, Group } from '@/lib/types';

function byGroup(categories: Category[], groups: Group[]) {
  return groups
    .map((g) => ({ group: g, items: categories.filter((c) => c.groupCode === g.code && c.isActive) }))
    .filter((g) => g.items.length);
}

export function CategorySelect({
  categories,
  groups,
  value,
  onChange,
  placeholder = 'Select a category',
  allowEmpty = false,
  className,
}: {
  categories: Category[];
  groups: Group[];
  value: string;
  onChange: (code: string) => void;
  placeholder?: string;
  allowEmpty?: boolean;
  className?: string;
}) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label={placeholder}>
      {allowEmpty || !value ? <option value="">{placeholder}</option> : null}
      {byGroup(categories, groups).map(({ group, items }) => (
        <optgroup key={group.code} label={group.name}>
          {items.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}

export function CategoryChecklist({
  categories,
  groups,
  value,
  onChange,
  max = 12,
}: {
  categories: Category[];
  groups: Group[];
  value: string[];
  onChange: (codes: string[]) => void;
  max?: number;
}) {
  const toggle = (code: string) =>
    onChange(value.includes(code) ? value.filter((c) => c !== code) : value.length >= max ? value : [...value, code]);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {byGroup(categories, groups).map(({ group, items }) => (
        <fieldset key={group.code}>
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{group.name}</legend>
          <div className="flex flex-col items-start">
            {items.map((c) => (
              <Checkbox key={c.code} label={c.name} checked={value.includes(c.code)} onChange={() => toggle(c.code)} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
