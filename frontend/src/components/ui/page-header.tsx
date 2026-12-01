import type { ReactNode } from 'react';

/**
 * Page title row of the admin portal: a quiet icon beside the title (the sidebar uses the same one), a one-line
 * description and the page's actions. No colored tiles: the title is what the eye should land on.
 */
export function PageHeader({ title, description, actions, icon }: { title: string; description?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-fade-in">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-[28px]">
          {icon ? (
            <span aria-hidden className="shrink-0 text-brand-600 [&_svg]:size-6">
              {icon}
            </span>
          ) : null}
          {title}
        </h1>
        {description ? <p className="mt-1 max-w-2xl text-[15px] text-stone-600">{description}</p> : null}
      </div>
      {actions ? <div className="no-print flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
