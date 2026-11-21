'use client';

import { Archive, Download, FilePlus2, FileText, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { CategorySelect } from '@/components/category-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/field';
import { IconTile } from '@/components/ui/icon-tile';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';
import { api, downloadFile, errorMessage, useApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { ReportListItem } from '@/lib/types';
import { REPORT_LABEL, REPORT_TYPES, type ReportType } from './report-types';

export function ReportsView() {
  const router = useRouter();
  const { notify } = useToast();
  const { categories, groups } = useCategories();
  const { data, error, isLoading, mutate } = useApi<{ data: ReportListItem[] }>('/reports');
  const [type, setType] = useState<ReportType>('area_profile');
  const [area, setArea] = useState('');
  const [category, setCategory] = useState('health_center');
  const [radius, setRadius] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ReportListItem | null>(null);
  const meta = REPORT_TYPES.find((t) => t.value === type)!;

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (meta.needsArea && !area) {
      setFormError('Select an area for this report.');
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { type };
      if (title) body.title = title;
      if (meta.needsArea) body.area = area;
      if (meta.needsCategory) {
        body.category = category;
        if (radius) body.radius = Number(radius);
      }
      const r = await api<{ data: { id: string } }>('/reports', { method: 'POST', body });
      router.push(`/admin/reports/${r.data.id}`);
    } catch (err) {
      setFormError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        description={
          <span className="inline-flex items-center gap-1.5">
            Printable reports that keep their results.
            <InfoTip label="About saved reports">Each report stores its results, so it stays reproducible after the data changes.</InfoTip>
          </span>
        }
        icon={<FileText />}
        accent="ube"
      />
      <div className="grid items-start gap-5 xl:grid-cols-[400px_1fr]">
        <Card>
          <CardHeader title="New report" icon={<IconTile icon={<FilePlus2 />} accent="ube" size="sm" />} />
          <CardBody>
            <form onSubmit={generate} className="space-y-3">
              {formError ? <Alert tone="danger">{formError}</Alert> : null}
              <Field label="Report type" hint={meta.description}>
                <Select value={type} onChange={(e) => setType(e.target.value as ReportType)}>
                  {REPORT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              {meta.needsArea ? (
                <Field label="Area">
                  <AreaPicker value={area} onChange={setArea} nationalLabel="Select a region" />
                </Field>
              ) : null}
              {meta.needsCategory ? (
                <div className="grid grid-cols-[1fr_120px] gap-2">
                  <Field label="Facility category">
                    <CategorySelect categories={categories} groups={groups} value={category} onChange={setCategory} />
                  </Field>
                  <Field label="Radius (m)">
                    <Input type="number" min={50} value={radius} onChange={(e) => setRadius(e.target.value)} placeholder="Default" />
                  </Field>
                </div>
              ) : null}
              <Field label="Title (optional)">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Generated automatically" />
              </Field>
              <Button type="submit" loading={busy} icon={<FileText className="size-4" />} className="w-full">
                Generate report
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Saved reports" icon={<IconTile icon={<Archive />} accent="sand" size="sm" />} />
          {error ? <Alert tone="danger" className="m-4">{error.message}</Alert> : null}
          {isLoading && !data ? (
            <LoadingBlock />
          ) : !data?.data.length ? (
            <EmptyState icon={<FileText />} title="No reports yet">
              Generate one with the form.
            </EmptyState>
          ) : (
            <DataTable
              rows={data.data}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: 'title',
                  header: 'Report',
                  render: (r) => (
                    <Link href={`/admin/reports/${r.id}`} className="font-medium text-brand-700 hover:underline">
                      {r.title}
                    </Link>
                  ),
                },
                { key: 'type', header: 'Type', render: (r) => <Badge>{REPORT_LABEL[r.reportType]}</Badge> },
                { key: 'created', header: 'Created', render: (r) => <span className="whitespace-nowrap text-stone-600">{formatDate(r.createdAt)}{r.createdByName ? ` · ${r.createdByName}` : ''}</span> },
                {
                  key: 'actions',
                  header: '',
                  render: (r) => (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => downloadFile(`/reports/${r.id}/csv`, 'report.csv').catch((err) => notify(errorMessage(err), 'error'))}>
                        CSV
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setToDelete(r)} aria-label={`Delete ${r.title}`} />
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Card>
      </div>
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        title="Delete report?"
        confirmLabel="Delete"
        message={<p>{toDelete?.title}</p>}
        onConfirm={async () => {
          try {
            await api(`/reports/${toDelete!.id}`, { method: 'DELETE' });
            notify('Report deleted');
            void mutate();
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </div>
  );
}
