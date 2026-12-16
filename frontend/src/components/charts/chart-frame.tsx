'use client';

import { useState, type ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';

/** Card wrapper giving every chart a table-view twin (values never gated behind hover). */
export function ChartFrame({
  title,
  subtitle,
  table,
  actions,
  children,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  table?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  // Fade only on a switch, not when the card first appears.
  const [switched, setSwitched] = useState(false);
  return (
    <Card className={className}>
      <CardHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {actions}
            {table ? (
              <span className="no-print">
                <Segmented
                  ariaLabel="View"
                  value={view}
                  onChange={(v) => {
                    setView(v);
                    setSwitched(true);
                  }}
                  options={[
                    { value: 'chart', label: 'Chart' },
                    { value: 'table', label: 'Table' },
                  ]}
                />
              </span>
            ) : null}
          </>
        }
      />
      <CardBody>
        {/* Switching between the chart and its table fades the new view in. */}
        <div key={view} className={switched ? 'animate-fade-in' : undefined}>
          {view === 'chart' || !table ? children : table}
        </div>
      </CardBody>
    </Card>
  );
}

export function ChartTooltipBox({ title, rows }: { title: ReactNode; rows: { label: string; value: string; swatch?: string }[] }) {
  return (
    <div className="rounded-md border border-stone-200 bg-surface px-2.5 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-stone-900">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-1.5 text-stone-600">
          {r.swatch ? <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: r.swatch }} /> : null}
          <span>{r.label}:</span>
          <span className="tabular font-medium text-stone-900">{r.value}</span>
        </p>
      ))}
    </div>
  );
}
