import clsx from 'clsx';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const control =
  'block rounded-xl border border-stone-200 bg-white px-3 text-sm text-ink shadow-xs transition placeholder:text-stone-400 hover:border-stone-300 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-sand-100 disabled:text-stone-500';

/** Full width by default; a width utility in className (w-40, w-auto…) replaces it. */
const width = (className?: string) => (/(^|\s)w-/.test(className ?? '') ? undefined : 'w-full');

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-[13px] font-semibold text-stone-700">
        {label}
      </label>
      {children}
      {error ? <p className="text-xs text-red-700">{error}</p> : hint ? <p className="text-xs text-stone-500">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(control, width(className), 'h-10', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(control, width(className), 'h-10 cursor-pointer pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(control, width(className), 'py-2', className)} {...rest} />;
}

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    // The label is the tap target: at least 32px tall (40px on touch screens).
    <label className={clsx('inline-flex min-h-8 cursor-pointer items-center gap-2 text-sm text-stone-700 pointer-coarse:min-h-10', className)}>
      <input type="checkbox" className="size-4 shrink-0 rounded border-stone-300 accent-brand-600 pointer-coarse:size-5" {...rest} />
      {label}
    </label>
  );
}
