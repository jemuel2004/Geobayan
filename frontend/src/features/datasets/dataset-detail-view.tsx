'use client';

import { ArrowLeft, FileUp, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatNumber, formatPercent, KIND_LABEL, LEVEL_LABEL, STATUS_LABEL } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { Dataset } from '@/lib/types';
import { DatasetActions } from './dataset-actions';
import { ImportDialog } from './import-dialog';
import { JobReport, JobStatusBadge } from './job-report';
import { DatasetStatusBadge, KIND_INFO } from './kinds';

type Row = Record<string, unknown>;
const PAGE = 25;

const RECORD_COLUMNS: Record<Dataset['kind'], Column<Row>[]> = {
  facilities: [
    { key: 'id', header: 'ID', align: 'right' },
    { key: 'name', header: 'Name', render: (r) => String(r.name ?? '—') },
    { key: 'categoryCode', header: 'Category' },
    { key: 'status', header: 'Status', render: (r) => STATUS_LABEL[String(r.status)] ?? String(r.status) },
    { key: 'barangayName', header: 'Barangay', render: (r) => String(r.barangayName ?? 'Unassigned') },
    { key: 'municipalityName', header: 'City / Mun.', render: (r) => String(r.municipalityName ?? '—') },
    { key: 'coords', header: 'Lat, Lon', render: (r) => <span className="tabular whitespace-nowrap text-xs">{`${r.lat}, ${r.lon}`}</span> },
  ],
  population: [
    { key: 'psgcCode', header: 'PSGC' },
    { key: 'name', header: 'Area', render: (r) => String(r.name ?? 'No matching boundary') },
    { key: 'year', header: 'Year', align: 'right' },
    { key: 'population', header: 'Population', align: 'right', render: (r) => formatNumber(Number(r.population)) },
    { key: 'households', header: 'Households', align: 'right', render: (r) => formatNumber(r.households as number | null) },
  ],
  boundaries: [
    { key: 'psgcCode', header: 'PSGC' },
    { key: 'name', header: 'Name' },
    { key: 'level', header: 'Level', render: (r) => LEVEL_LABEL[String(r.level)] ?? String(r.level) },
    { key: 'parentPsgc', header: 'Parent', render: (r) => String(r.parentPsgc ?? '—') },
    { key: 'areaKm2', header: 'Area (km²)', align: 'right', render: (r) => formatNumber(r.areaKm2 as number | null, 2) },
  ],
};

export function DatasetDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const [importing, setImporting] = useState(false);
  const [page, setPage] = useState(1);
  const { data, error, isLoading, mutate } = useApi<{ data: Dataset }>(`/datasets/${id}`, {
    refreshInterval: (latest) => (latest?.data.status === 'importing' ? 2000 : 0),
  });
  const { data: records, mutate: refreshRecords } = useApi<{ data: Row[]; total: number }>(`/datasets/${id}/records?limit=${PAGE}&offset=${(page - 1) * PAGE}`);
  const d = data?.data;
  const { categories } = useCategories();
  const columns = useMemo(() => {
    const names = new Map(categories.map((c) => [c.code, c.name]));
    return (d ? RECORD_COLUMNS[d.kind] : []).map((c) => (c.key === 'categoryCode' ? { ...c, render: (r: Row) => names.get(String(r.categoryCode)) ?? String(r.categoryCode ?? '—') } : c));
  }, [d, categories]);

  // Show the new rows once an import (from any window) has changed the record count.
  const recordCount = d?.recordCount;
  const status = d?.status;
  const shownCount = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (recordCount === undefined || status === 'importing') return;
    if (shownCount.current !== undefined && shownCount.current !== recordCount) void refreshRecords();
    shownCount.current = recordCount;
  }, [recordCount, status, refreshRecords]);
  const refresh = () => {
    void mutate();
    void refreshRecords();
  };

  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (isLoading || !d) return <LoadingBlock />;

  const stats = (d.stats ?? {}) as Record<string, unknown>;
  const quality = d.quality as Record<string, number | null>;
  const breakdown =
    d.kind === 'facilities'
      ? ((stats.byCategory as { name: string; count: number }[] | undefined) ?? []).map((c) => ({ label: c.name, value: c.count })).sort((a, b) => b.value - a.value)
      : d.kind === 'boundaries'
        ? ((stats.byLevel as { level: string; count: number }[] | undefined) ?? []).map((c) => ({ label: LEVEL_LABEL[c.level] ?? c.level, value: c.count }))
        : ((stats.byYear as { year: number; records: number }[] | undefined) ?? []).map((c) => ({ label: String(c.year), value: c.records }));

  const facts: { label: string; value: string }[] =
    d.kind === 'facilities'
      ? [
          { label: 'Verified', value: formatNumber(stats.verified as number) },
          { label: 'Unnamed', value: formatNumber(stats.unnamed as number) },
          { label: 'Not in a barangay', value: formatNumber(stats.unassigned as number) },
          { label: 'Cities / municipalities', value: formatNumber(stats.municipalities as number) },
        ]
      : d.kind === 'population'
        ? [
            { label: 'Census years', value: formatNumber(stats.years as number) },
            { label: 'First year', value: String(stats.firstYear ?? '—') },
            { label: 'Latest year', value: String(stats.lastYear ?? '—') },
            { label: 'Codes without boundary', value: formatNumber(stats.unmatched as number) },
          ]
        : [
            { label: 'Total area', value: `${formatNumber(stats.areaKm2 as number)} km²` },
            { label: 'Without parent', value: formatNumber(stats.orphans as number) },
          ];

  return (
    <div className="space-y-5">
      <Link href="/admin/datasets" className="inline-flex items-center gap-1.5 rounded-full py-1 pr-3 text-sm font-semibold text-stone-500 transition hover:text-brand-700">
        <ArrowLeft className="size-4" /> All datasets
      </Link>
      <PageHeader
        title={d.name}
        description={d.description ?? undefined}
        icon={KIND_INFO[d.kind].icon}
        actions={<DatasetActions dataset={d} onChanged={refresh} onDeleted={() => router.replace('/admin/datasets')} />}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid gap-4">
          <Card>
            <CardHeader title="Records and quality" actions={<DatasetStatusBadge status={d.status} />} />
            <CardBody>
              <p className="font-display text-4xl font-semibold text-ink">{formatNumber(d.recordCount)}</p>
              <p className="text-sm text-stone-500">records</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                {facts.map((f) => (
                  <div key={f.label} className="rounded-xl bg-sand-50 px-3 py-2 ring-1 ring-inset ring-sand-200/70">
                    <dt className="text-[11px] text-stone-500">{f.label}</dt>
                    <dd className="font-semibold">{f.value}</dd>
                  </div>
                ))}
              </dl>
              {quality?.validityRate !== undefined && quality?.validityRate !== null ? (
                <p className="mt-3 text-sm text-stone-600">
                  Last import: {formatPercent(quality.validityRate)} of rows valid · {formatNumber(quality.duplicateRows)} duplicates skipped
                </p>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Provenance" />
            <CardBody>
              <dl className="space-y-2 text-sm">
                {[
                  ['Kind', KIND_LABEL[d.kind]],
                  ['Source', d.sourceName ?? '—'],
                  ['License', d.license ?? '—'],
                  ['Attribution', d.attribution ?? '—'],
                  ['Coverage', d.coverageArea ?? '—'],
                  ['Created', `${formatDate(d.createdAt)}${d.createdByName ? ` by ${d.createdByName}` : ''}`],
                  ['Published', d.isPublished ? formatDate(d.publishedAt) : 'No (internal only)'],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[110px_1fr] gap-2">
                    <dt className="text-stone-500">{k}</dt>
                    <dd className="break-words text-stone-800">{v}</dd>
                  </div>
                ))}
                {d.sourceUrl ? (
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <dt className="text-stone-500">Source URL</dt>
                    <dd className="break-all">
                      <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                        {d.sourceUrl}
                      </a>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </CardBody>
          </Card>
        </div>
        <ChartFrame
          title={d.kind === 'facilities' ? 'By category' : d.kind === 'boundaries' ? 'By level' : 'By census year'}
          table={
            <DataTable
              rows={breakdown}
              rowKey={(r) => r.label}
              columns={[
                { key: 'label', header: 'Group' },
                { key: 'value', header: 'Records', align: 'right', render: (r) => formatNumber(r.value) },
              ]}
            />
          }
        >
          {breakdown.length ? <BarListChart data={breakdown} valueLabel="Records" /> : <p className="text-sm text-stone-500">No records yet.</p>}
        </ChartFrame>
      </div>

      <Card className="overflow-hidden">
        <CardHeader title="Records" subtitle="Cleaned records as stored" />
        {d.recordCount === 0 && d.status !== 'importing' ? (
          <EmptyState
            icon={<FileUp />}
            title="No records yet"
            action={
              can('planner') ? (
                <Button icon={<Upload className="size-4" />} onClick={() => setImporting(true)}>
                  Import files
                </Button>
              ) : undefined
            }
          >
            Import a {KIND_INFO[d.kind].formats} file into this dataset.
          </EmptyState>
        ) : (
          <>
            <DataTable rows={records?.data ?? []} rowKey={(r) => String(r.id ?? `${r.psgcCode}:${r.year ?? ''}`)} columns={columns} dense />
            <Pagination page={page} pageSize={PAGE} total={records?.total ?? 0} onPage={setPage} />
          </>
        )}
      </Card>

      <Card>
        <CardHeader title="Import history" subtitle="Validation and cleaning report per file" />
        <CardBody className="space-y-3">
          {d.jobs?.length ? (
            d.jobs.map((job, i) => (
              <details key={job.id} open={i === 0} className="rounded-xl border border-stone-200/80 bg-sand-50/40 p-3.5">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                  <JobStatusBadge status={job.status} />
                  <span className="font-medium">{job.fileName}</span>
                  <span className="text-stone-500">
                    {formatDate(job.createdAt)} · {formatNumber(job.insertedRows)} new · {formatNumber(job.updatedRows)} updated
                  </span>
                  {job.invalidRows ? <Badge tone="warning">{formatNumber(job.invalidRows)} rejected</Badge> : null}
                </summary>
                <div className="mt-3">
                  <JobReport job={job} />
                </div>
              </details>
            ))
          ) : (
            <p className="text-sm text-stone-500">No files imported yet.</p>
          )}
        </CardBody>
      </Card>

      <ImportDialog
        open={importing}
        dataset={d}
        onClose={() => {
          setImporting(false);
          refresh();
        }}
        onDone={refresh}
      />
    </div>
  );
}
