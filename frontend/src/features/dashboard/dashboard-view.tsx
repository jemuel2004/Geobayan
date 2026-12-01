'use client';

import clsx from 'clsx';
import {
  Activity,
  ChevronRight,
  Database,
  FileUp,
  Gauge,
  History,
  MapPinned,
  MapPinOff,
  Map as MapIcon,
  ShieldQuestion,
  Tag,
  Target,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { TopoLines } from '@/components/decor/topo-lines';
import { FacilityStatusBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { IconTile } from '@/components/ui/icon-tile';
import { InfoTip } from '@/components/ui/info-tip';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatCompact, formatDate, formatNumber, formatPercent } from '@/lib/format';
import type { Overview } from '@/lib/types';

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

  return (
    <div className="space-y-6">
      {/* welcome banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-800 to-brand-950 p-6 text-white shadow-lift sm:p-8 animate-fade-in">
        <TopoLines className="absolute inset-0 h-full w-full text-white/[0.07]" animate={false} centers={[{ x: 1000, y: 300, seed: 3.2 }]} rings={10} />
        <div aria-hidden className="absolute -right-10 -top-24 size-72 rounded-full bg-ube-400/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-28 left-1/3 size-64 rounded-full bg-sun-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-sun-300">{greeting()},</p>
            <h1 className="mt-1 text-3xl font-semibold sm:text-[34px]">{firstName}</h1>
            <p className="mt-1.5 text-sm text-white/65">Your community infrastructure at a glance.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/admin/datasets" variant="light" icon={<FileUp className="size-4" />}>
              Import data
            </ButtonLink>
            <ButtonLink href="/admin/gaps" className="bg-sun-400 text-brand-950 hover:bg-sun-300" icon={<Target className="size-4" />}>
              Find gaps
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* area filter */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-stone-500">Showing</span>
        <AreaPicker value={area} onChange={setArea} nationalLabel="Whole database" />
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
        <div className={clsx('space-y-6', isValidating && 'is-refreshing')}>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Facilities"
              value={t.facilities}
              format={formatCompact}
              sub={`${formatPercent(t.facilities ? t.verified / t.facilities : null, 0)} field-verified`}
              icon={<MapPinned />}
              accent="coral"
            />
            <StatTile
              label="Barangays"
              value={t.barangays}
              format={formatCompact}
              sub={`${formatNumber(t.municipalities)} cities / municipalities`}
              icon={<MapIcon />}
              accent="ocean"
            />
            <StatTile
              label="Population"
              value={t.population}
              format={formatCompact}
              sub={t.censusYear ? `Census ${t.censusYear}` : 'No census loaded'}
              icon={<Users />}
              accent="sun"
            />
            <StatTile
              label="Datasets"
              value={o.datasets?.total}
              sub={`${formatNumber(o.datasets?.published)} published`}
              icon={<Database />}
              accent="ube"
            />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            <ChartFrame
              title="Facilities by category"
              subtitle={o.area ? o.area.name : undefined}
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
              <BarListChart data={byCategory} valueLabel="Facilities" labelWidth={200} />
            </ChartFrame>
            <div className="space-y-5">
              <ChartFrame
                title={
                  <span className="inline-flex items-center gap-1.5">
                    Barangays without the service
                    <InfoTip label="About this chart">
                      Essential categories (see Settings) with no facility inside the barangay boundary. A neighbor&apos;s facility may still
                      serve them: check Accessibility.
                    </InfoTip>
                  </span>
                }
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
                <BarListChart data={without} valueLabel="Barangays without" labelWidth={200} />
              </ChartFrame>

              <div className="grid gap-5 sm:grid-cols-2">
                <Card>
                  <CardHeader title="Needs attention" icon={<IconTile icon={<Gauge />} accent="coral" size="sm" />} />
                  <CardBody className="space-y-1">
                    {[
                      { label: 'Not in a barangay', value: t.unassigned, href: '/admin/facilities?unassigned=true', icon: <MapPinOff /> },
                      { label: 'Without a name', value: t.unnamed, href: '/admin/facilities', icon: <Tag /> },
                      { label: 'Not verified', value: t.facilities - t.verified, href: '/admin/facilities?verified=false', icon: <ShieldQuestion /> },
                    ].map((q) => (
                      <QuickRow key={q.label} href={q.href} icon={q.icon} label={q.label} value={formatNumber(q.value)} />
                    ))}
                  </CardBody>
                </Card>
                <Card>
                  <CardHeader title="Operational status" icon={<IconTile icon={<Activity />} accent="leaf" size="sm" />} />
                  <CardBody className="space-y-2.5">
                    {o.byStatus.length ? (
                      o.byStatus.map((s) => (
                        <div key={s.status} className="flex items-center justify-between gap-3">
                          <FacilityStatusBadge status={s.status} />
                          <span className="tabular text-sm font-semibold text-ink">{formatNumber(s.count)}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-stone-500">No facilities yet.</p>
                    )}
                  </CardBody>
                </Card>
              </div>
            </div>
          </div>

          <Card>
            <CardHeader
              title="Recent imports"
              icon={<IconTile icon={<History />} accent="ube" size="sm" />}
              actions={
                <Link href="/admin/datasets" className="-my-2 inline-block py-2 text-xs font-semibold text-brand-700 hover:underline">
                  View all
                </Link>
              }
            />
            <CardBody>
              {o.recentImports?.length ? (
                <div className="grid gap-1 md:grid-cols-2">
                  {o.recentImports.slice(0, 6).map((j) => (
                    <Link key={j.id} href={`/admin/datasets/${j.datasetId}`} className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-sand-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{j.datasetName}</span>
                        <span className="block truncate text-xs text-stone-500">
                          {formatNumber(j.insertedRows)} new · {formatDate(j.createdAt, false)}
                        </span>
                      </span>
                      <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize', JOB_TONE[j.status] ?? JOB_TONE.queued)}>{j.status}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-stone-500">No imports yet.</p>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function QuickRow({ href, icon, label, value }: { href: string; icon: ReactNode; label: string; value: string }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-sand-50">
      <span className="text-stone-400 [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span className="flex-1 text-sm text-stone-700">{label}</span>
      <span className="tabular text-sm font-semibold text-ink">{value}</span>
      <ChevronRight className="size-4 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" aria-hidden />
    </Link>
  );
}
