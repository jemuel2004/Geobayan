'use client';

import clsx from 'clsx';
import { ChevronRight, Database, FileUp, Target } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { CountUp } from '@/components/motion/count-up';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { InfoTip } from '@/components/ui/info-tip';
import { qs, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatCompact, formatDate, formatNumber, formatPercent, STATUS_LABEL } from '@/lib/format';
import { NO_DATA, STATUS } from '@/lib/palette';
import type { FacilityStatus, Overview } from '@/lib/types';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const JOB_TONE: Record<string, string> = {
  completed: 'bg-leaf-50 text-leaf-700',
  failed: 'bg-coral-50 text-coral-700',
  running: 'bg-sun-50 text-sun-700',
  queued: 'bg-sand-100 text-stone-600',
};

/** Status colors come from the reserved status palette (never reused for data series). */
const STATUS_COLOR: Record<FacilityStatus, string> = {
  operational: STATUS.good,
  under_construction: STATUS.warning,
  non_operational: STATUS.critical,
  unknown: NO_DATA,
};

/** Charts show the leading bars; the table view lists every row. */
const TOP = 8;

/** A share as a whole percent, without rounding a few records to "0%" or nearly all of them to "100%". */
function share(count: number, total: number): string {
  const x = count / Math.max(1, total);
  if (x > 0 && x < 0.01) return '<1%';
  if (x > 0.99 && x < 1) return '>99%';
  return formatPercent(x, 0);
}

/**
 * Admin home, ordered by what a planner does first: the key figures, then the work queue (records to fix, facility
 * status, latest imports), then the two analysis charts. Every number links to or explains its source.
 */
export function DashboardView() {
  const { user } = useAuth();
  const [area, setArea] = useState('');
  const { data, error, isLoading, isValidating } = useApi<{ data: Overview }>(`/analytics/overview${qs({ area })}`);
  const o = data?.data;

  const byCategory = useMemo(
    () => (o?.byCategory ?? []).map((c) => ({ label: c.name, value: c.count })).sort((a, b) => b.value - a.value),
    [o],
  );
  const without = useMemo(
    () => (o?.barangaysWithout ?? []).map((b) => ({ label: b.name, value: b.barangays })).sort((a, b) => b.value - a.value),
    [o],
  );
  const t = o?.totals;
  const empty = o && t?.facilities === 0 && t.barangays === 0;
  const firstName = user?.fullName.split(/\s+/)[0] ?? '';
  const statusTotal = (o?.byStatus ?? []).reduce((s, x) => s + x.count, 0);

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* ------------------------------------------------------------ header */}
      <header className="flex flex-col gap-5 animate-fade-in lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-semibold text-brand-700">{greeting()}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-[34px]">{firstName || 'Welcome back'}</h1>
          <p className="mt-1.5 text-[15px] text-stone-600">Your community infrastructure at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/admin/datasets" variant="secondary" icon={<FileUp className="size-4" />}>
            Import data
          </ButtonLink>
          <ButtonLink href="/admin/gaps" icon={<Target className="size-4" />}>
            Find gaps
          </ButtonLink>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sand-200 bg-white p-3">
        <span className="pl-1 text-sm font-semibold text-stone-600">Showing</span>
        <AreaPicker value={area} onChange={setArea} nationalLabel="Whole database" />
        {isValidating && o ? <span className="text-sm text-stone-400">Updating…</span> : null}
      </div>

      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      {isLoading && !o ? <LoadingBlock /> : null}
      {empty ? (
        <Card>
          <EmptyState
            icon={<Database />}
            title="No data loaded yet"
            action={
              <ButtonLink href="/admin/datasets" icon={<FileUp className="size-4" />}>
                Go to datasets
              </ButtonLink>
            }
          >
            Load boundaries, census population and facilities to start the analysis.
          </EmptyState>
        </Card>
      ) : null}

      {o && t ? (
        <div className={clsx('space-y-6 sm:space-y-8', isValidating && 'is-refreshing')}>
          {/* -------------------------------------------------- key figures */}
          {/* The figures count up and the cards rise in turn when the data first arrives (globals.css .gb-stagger). */}
          <section aria-label="Key figures" className="gb-stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi
              label="Facilities"
              value={<CountUp value={t.facilities} format={formatCompact} />}
              note={`${formatPercent(t.facilities ? t.verified / t.facilities : null, 0)} field-verified`}
            />
            <Kpi label="Barangays" value={<CountUp value={t.barangays} format={formatCompact} />} note={`${formatNumber(t.municipalities)} cities and municipalities`} />
            <Kpi label="Population" value={<CountUp value={t.population} format={formatCompact} />} note={t.censusYear ? `${t.censusYear} census` : 'No census loaded'} />
            <Kpi label="Datasets" value={<CountUp value={o.datasets?.total} />} note={`${formatNumber(o.datasets?.published)} published`} />
          </section>

          {/* --------------------------------------------------- work queue */}
          <div className="gb-stagger grid gap-4 lg:grid-cols-3" style={{ '--stagger-base': '180ms' } as CSSProperties}>
            <Card className="h-full">
              <CardHeader title="Needs attention" subtitle="Records to check or complete" />
              <CardBody className="space-y-1">
                {[
                  { label: 'Not in a barangay', value: t.unassigned, href: '/admin/facilities?unassigned=true' },
                  { label: 'Without a name', value: t.unnamed, href: '/admin/facilities' },
                  { label: 'Not verified in the field', value: t.facilities - t.verified, href: '/admin/facilities?verified=false' },
                ].map((q) => (
                  <QuickRow key={q.label} href={q.href} label={q.label} value={q.value} />
                ))}
              </CardBody>
            </Card>

            <Card className="h-full">
              <CardHeader title="Operational status" subtitle={`${formatNumber(statusTotal)} facilities`} />
              <CardBody>
                {o.byStatus.length ? (
                  <>
                    <div className="gb-wipe flex h-3 gap-0.5 overflow-hidden rounded-full bg-sand-100" role="img" aria-label="Share of facilities by operational status">
                      {o.byStatus.map((s) => (
                        <span
                          key={s.status}
                          className="h-full min-w-[3px]"
                          style={{ width: `${(s.count / Math.max(1, statusTotal)) * 100}%`, background: STATUS_COLOR[s.status] }}
                        />
                      ))}
                    </div>
                    <ul className="mt-4 space-y-2.5">
                      {o.byStatus.map((s) => (
                        <li key={s.status} className="flex items-center gap-3 text-[15px]">
                          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[s.status] }} />
                          <span className="min-w-0 flex-1 text-stone-700">{STATUS_LABEL[s.status] ?? s.status}</span>
                          <span className="tabular font-semibold text-ink">{formatNumber(s.count)}</span>
                          <span className="tabular w-12 text-right text-sm text-stone-500">{share(s.count, statusTotal)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-sm text-stone-500">No facilities yet.</p>
                )}
              </CardBody>
            </Card>

            <Card className="h-full">
              <CardHeader
                title="Recent imports"
                subtitle="Latest data loaded"
                actions={
                  <Link href="/admin/datasets" className="-my-2 inline-block py-2 text-sm font-semibold text-brand-700 hover:underline">
                    View all
                  </Link>
                }
              />
              <CardBody className="space-y-0.5">
                {o.recentImports?.length ? (
                  o.recentImports.slice(0, 5).map((j) => (
                    <Link key={j.id} href={`/admin/datasets/${j.datasetId}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-sand-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">{j.datasetName}</span>
                        <span className="block truncate text-[13px] text-stone-500">
                          {formatNumber(j.insertedRows)} new · {formatDate(j.createdAt, false)}
                        </span>
                      </span>
                      <span className={clsx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize', JOB_TONE[j.status] ?? JOB_TONE.queued)}>{j.status}</span>
                    </Link>
                  ))
                ) : (
                  <p className="text-sm text-stone-500">No imports yet.</p>
                )}
              </CardBody>
            </Card>
          </div>

          {/* ------------------------------------------------------ analysis */}
          <div className="gb-stagger grid items-start gap-4 xl:grid-cols-2" style={{ '--stagger-base': '320ms' } as CSSProperties}>
            <ChartFrame
              title={
                <span className="inline-flex items-center gap-2">
                  Barangays without the service
                  <InfoTip label="About this chart">
                    Essential categories (see Settings) with no facility inside the barangay boundary. A neighbor&apos;s facility may still
                    serve them: check Accessibility.
                  </InfoTip>
                </span>
              }
              subtitle={without.length > TOP ? `Top ${TOP} of ${without.length} · the table lists all` : undefined}
              table={
                <DataTable
                  rows={without}
                  rowKey={(r) => r.label}
                  columns={[
                    { key: 'label', header: 'Category' },
                    { key: 'value', header: 'Barangays without', align: 'right', render: (r) => formatNumber(r.value) },
                    { key: 'share', header: 'Share', align: 'right', render: (r) => formatPercent(t.barangays ? r.value / t.barangays : null) },
                  ]}
                />
              }
            >
              <BarListChart data={without.slice(0, TOP)} valueLabel="Barangays without" labelWidth={200} />
            </ChartFrame>
            <ChartFrame
              title="Facilities by category"
              subtitle={byCategory.length > TOP ? `Top ${TOP} of ${byCategory.length} · the table lists all` : o.area ? o.area.name : undefined}
              table={
                <DataTable
                  rows={byCategory}
                  rowKey={(r) => r.label}
                  columns={[
                    { key: 'label', header: 'Category', sortValue: (r) => r.label },
                    { key: 'value', header: 'Facilities', align: 'right', sortValue: (r) => r.value, render: (r) => formatNumber(r.value) },
                  ]}
                />
              }
            >
              <BarListChart data={byCategory.slice(0, TOP)} valueLabel="Facilities" labelWidth={200} />
            </ChartFrame>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One key figure: label, value and a line of context. Plain type, no decoration. */
function Kpi({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-4 sm:p-5">
      <p className="text-sm text-stone-600">{label}</p>
      <p className="tabular mt-1.5 font-display text-[28px] font-semibold leading-none text-ink sm:text-[32px]">{value}</p>
      <p className="mt-2 text-[13px] leading-snug text-stone-500">{note}</p>
    </div>
  );
}

/** A count that needs follow-up, linking straight to the filtered list. Non-zero counts get a coral marker. */
function QuickRow({ href, label, value }: { href: string; label: string; value: number }) {
  return (
    <Link href={href} className="group -mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 transition hover:bg-sand-50">
      <span aria-hidden className={clsx('size-2 shrink-0 rounded-full', value > 0 ? 'bg-coral-500' : 'bg-leaf-500')} />
      <span className="flex-1 text-[15px] text-stone-700">{label}</span>
      <span className="tabular text-[15px] font-semibold text-ink">{formatNumber(value)}</span>
      <ChevronRight className="size-4 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" aria-hidden />
    </Link>
  );
}
