'use client';

import clsx from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** Modal dialog on the native <dialog> element (focus trap, Esc, backdrop). */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={clsx(
        'gb-dialog m-auto w-[calc(100%-2rem)] rounded-3xl border border-stone-200 bg-surface p-0 text-ink shadow-lift',
        size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : 'max-w-xl',
      )}
    >
      {open ? (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-start justify-between gap-4 px-6 pb-3 pt-5">
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              {description ? <p className="mt-1 text-sm text-stone-500">{description}</p> : null}
            </div>
            <button type="button" onClick={onClose} className="rounded-full p-1.5 text-stone-500 transition hover:bg-sand-100 hover:text-ink" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>
          <div className="thin-scroll-light overflow-y-auto px-6 pb-5 pt-2">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-sand-100 bg-sand-50/60 px-6 py-3.5">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
