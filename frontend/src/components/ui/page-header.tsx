import type { ReactNode } from 'react';
import { IconTile, type Accent } from './icon-tile';

export function PageHeader({
  title,
  description,
  actions,
  icon,
  accent = 'ocean',
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  accent?: Accent;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 animate-fade-in">
      <div className="flex min-w-0 items-center gap-4">
        {icon ? <IconTile icon={icon} accent={accent} size="lg" solid /> : null}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-ink sm:text-[28px]">{title}</h1>
          {description ? <p className="mt-0.5 max-w-2xl text-sm text-stone-500">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="no-print flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
