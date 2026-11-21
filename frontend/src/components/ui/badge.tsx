import clsx from 'clsx';
import { AlertTriangle, CircleCheck, CircleDot, CircleHelp, Construction, OctagonAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { STATUS_LABEL } from '@/lib/format';
import { STATUS } from '@/lib/palette';
import type { FacilityStatus, NeedClass } from '@/lib/types';

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';
const tones: Record<Tone, string> = {
  neutral: 'bg-sand-100 text-stone-700 ring-sand-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  success: 'bg-leaf-50 text-leaf-700 ring-leaf-200',
  warning: 'bg-sun-50 text-sun-700 ring-sun-200',
  danger: 'bg-coral-50 text-coral-700 ring-coral-200',
};

export function Badge({ tone = 'neutral', icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', tones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** Status colors never carry meaning alone: each badge has an icon and a label. */
function StatusDot({ color }: { color: string }) {
  return <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: color }} />;
}

export function FacilityStatusBadge({ status }: { status: FacilityStatus }) {
  const map: Record<FacilityStatus, { tone: Tone; icon: ReactNode }> = {
    operational: { tone: 'success', icon: <CircleCheck className="size-3.5" aria-hidden /> },
    non_operational: { tone: 'danger', icon: <OctagonAlert className="size-3.5" aria-hidden /> },
    under_construction: { tone: 'warning', icon: <Construction className="size-3.5" aria-hidden /> },
    unknown: { tone: 'neutral', icon: <CircleHelp className="size-3.5" aria-hidden /> },
  };
  return (
    <Badge tone={map[status].tone} icon={map[status].icon}>
      {STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

export const NEED_META: Record<NeedClass, { label: string; color: string; tone: Tone }> = {
  high: { label: 'High need', color: STATUS.critical, tone: 'danger' },
  moderate: { label: 'Moderate need', color: STATUS.warning, tone: 'warning' },
  low: { label: 'Low need', color: STATUS.good, tone: 'success' },
};

export function NeedBadge({ need }: { need: NeedClass }) {
  const meta = NEED_META[need];
  const icon =
    need === 'high' ? <AlertTriangle className="size-3.5" aria-hidden /> : need === 'moderate' ? <CircleDot className="size-3.5" aria-hidden /> : <CircleCheck className="size-3.5" aria-hidden />;
  return (
    <Badge tone={meta.tone} icon={icon}>
      <StatusDot color={meta.color} />
      {meta.label}
    </Badge>
  );
}
