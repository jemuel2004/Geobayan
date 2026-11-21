'use client';

import { Database, FlaskConical, Upload } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { IconTile } from '@/components/ui/icon-tile';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatNumber, KIND_LABEL } from '@/lib/format';
import type { Dataset, DatasetKind } from '@/lib/types';
import { DatasetActions } from './dataset-actions';
import { ImportDialog } from './import-dialog';
import { ImportQueuePanel } from './import-queue-panel';
import { DatasetStatusBadge, KIND_INFO, KIND_ORDER } from './kinds';
import { LoadGuide } from './load-guide';

export function DatasetsView() {
  const { can } = useAuth();
  const canImport = can('planner');
  const [kind, setKind] = useState<'all' | DatasetKind>('all');
  /** Open import window; `kind` preselects the kind of data. */
  const [importing, setImporting] = useState<{ kind: DatasetKind | null } | null>(null);
  // One list for all kinds: the setup guide needs every kind, the table filters it here.
  const { data, error, isLoading, mutate } = useApi<{ data: Dataset[] }>('/datasets', {
    refreshInterval: (latest) => (latest?.data.some((d) => d.status === 'importing') ? 2000 : 0),
  });
  const all = data?.data ?? [];
  const rows = kind === 'all' ? all : all.filter((d) => d.kind === kind);

  return (
    <div>
      <PageHeader
        title="Datasets"
        description={
          <span className="inline-flex items-center gap-1.5">
            Facility, boundary and population data behind every analysis.
            <InfoTip label="About large loads">National loads run through the gis-processing pipeline and appear here too.</InfoTip>
          </span>
        }
        icon={<Database />}
        accent="ube"
        actions={
          canImport ? (
            <Button icon={<Upload className="size-4" />} onClick={() => setImporting({ kind: null })}>
              Import data
            </Button>
          ) : null
        }
      />
      {error ? <Alert tone="danger">{error.message}</Alert> : null}

      {isLoading && !data ? (
        <Card>
          <LoadingBlock />
        </Card>
      ) : (
        <>
          <ImportQueuePanel active={all.some((d) => d.status === 'importing')} onChange={() => void mutate()} />
          {canImport ? <LoadGuide datasets={all} onImport={(k) => setImporting({ kind: k })} /> : null}
          {all.length === 0 ? (
            canImport ? null : (
              <Card>
                <EmptyState icon={<Database />} title="No data yet">
                  An administrator or planner has to import boundaries, population and facilities first.
                </EmptyState>
              </Card>
            )
          ) : (
            <>
              <div className="mb-4">
                <Segmented
                  ariaLabel="Dataset kind"
                  value={kind}
                  onChange={setKind}
                  options={[{ value: 'all', label: 'All' }, ...KIND_ORDER.map((k) => ({ value: k, label: KIND_INFO[k].title }))]}
                />
              </div>
              <Card className="overflow-hidden">
                <DataTable
                  rows={rows}
                  rowKey={(d) => d.id}
                  empty={kind === 'all' ? 'No datasets yet.' : `No ${KIND_INFO[kind].title.toLowerCase()} datasets yet.`}
                  columns={[
                    {
                      key: 'name',
                      header: 'Dataset',
                      sortValue: (d) => d.name,
                      render: (d) => (
                        <div className="flex min-w-64 items-center gap-3">
                          <IconTile icon={KIND_INFO[d.kind].icon} accent={KIND_INFO[d.kind].accent} size="md" />
                          <div className="min-w-0">
                            <Link href={`/admin/datasets/${d.id}`} className="font-semibold text-ink hover:text-brand-700 hover:underline">
                              {d.name}
                            </Link>
                            <p className="text-xs text-stone-500">
                              {KIND_LABEL[d.kind]} · {d.sourceName ?? 'No source recorded'}
                            </p>
                          </div>
                        </div>
                      ),
                    },
                    { key: 'records', header: 'Records', align: 'right', sortValue: (d) => d.recordCount, render: (d) => formatNumber(d.recordCount) },
                    {
                      key: 'status',
                      header: 'Status',
                      render: (d) => (
                        <div className="flex flex-wrap gap-1">
                          <DatasetStatusBadge status={d.status} />
                          {d.isPublished ? <Badge tone="success">Public</Badge> : <Badge>Internal</Badge>}
                          {d.isDemo ? (
                            <Badge tone="warning" icon={<FlaskConical className="size-3" aria-hidden />}>
                              Demo
                            </Badge>
                          ) : null}
                        </div>
                      ),
                    },
                    {
                      key: 'updated',
                      header: 'Updated',
                      sortValue: (d) => d.updatedAt,
                      // Date only (time on hover), so the row's buttons fit on laptop screens.
                      render: (d) => (
                        <span className="whitespace-nowrap text-stone-600" title={formatDate(d.updatedAt)}>
                          {formatDate(d.updatedAt, false)}
                        </span>
                      ),
                    },
                    { key: 'actions', header: '', render: (d) => <DatasetActions dataset={d} onChanged={() => void mutate()} compact /> },
                  ]}
                />
              </Card>
            </>
          )}
        </>
      )}

      <ImportDialog
        open={importing !== null}
        kind={importing?.kind}
        onClose={() => {
          setImporting(null);
          void mutate();
        }}
        onDone={() => void mutate()}
      />
    </div>
  );
}
