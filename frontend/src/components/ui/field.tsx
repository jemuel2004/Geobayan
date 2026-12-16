'use client';

import clsx from 'clsx';
import { createContext, useContext, useId, type AriaAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

const control =
  'block rounded-xl border border-stone-200 bg-surface px-3 text-sm text-ink shadow-xs transition placeholder:text-stone-400 hover:border-stone-300 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-sand-100 disabled:text-stone-500';

/** Full width by default; a width utility in className (w-40, w-auto…) replaces it. */
const width = (className?: string) => (/(^|\s)w-/.test(className ?? '') ? undefined : 'w-full');

/** What a Field tells the control inside it. */
const FieldContext = createContext<{ id: string; note?: string; invalid: boolean } | null>(null);

/** Ties a control to the label, the hint and the error of its Field. The visible label is its name there. */
function useField<T extends AriaAttributes & { id?: string }>(props: T): T {
  const field = useContext(FieldContext);
  if (!field) return props;
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-label': undefined,
    'aria-describedby': props['aria-describedby'] ?? field.note,
    'aria-invalid': props['aria-invalid'] ?? (field.invalid || undefined),
  };
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  group,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** The control's id, when it brings its own. */
  htmlFor?: string;
  /** Several controls under one label, each with a name of its own. */
  group?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const ownId = useId();
  const id = htmlFor ?? ownId;
  const labelStyle = 'block text-[13px] font-semibold text-stone-700';
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div className={clsx('space-y-1.5', className)} {...(group ? { role: 'group', 'aria-labelledby': `${id}-label`, 'aria-describedby': note } : {})}>
      {group ? (
        <p id={`${id}-label`} className={labelStyle}>
          {label}
        </p>
      ) : (
        <label htmlFor={id} className={labelStyle}>
          {label}
        </label>
      )}
      <FieldContext value={group ? null : { id, note, invalid: Boolean(error) }}>{children}</FieldContext>
      {error ? (
        <p id={note} className="text-xs text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={note} className="text-xs text-stone-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(control, width(className), 'h-10', className)} {...useField(rest)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(control, width(className), 'gb-select h-10 cursor-pointer truncate pr-9', className)} {...useField(rest)}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(control, width(className), 'py-2', className)} {...useField(rest)} />;
}

/** A slider whose track is filled up to its value. */
export function Slider({ value, min, max, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max' | 'style'> & { value: number; min: number; max: number }) {
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      className={clsx('gb-range', className)}
      style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      {...useField(rest)}
    />
  );
}

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    // The label is the tap target: at least 32px tall (40px on touch screens).
    <label className={clsx('inline-flex min-h-8 cursor-pointer items-center gap-2 text-sm text-stone-700 pointer-coarse:min-h-10', className)}>
      <input type="checkbox" className="gb-tick pointer-coarse:size-5" {...rest} />
      {label}
    </label>
  );
}
