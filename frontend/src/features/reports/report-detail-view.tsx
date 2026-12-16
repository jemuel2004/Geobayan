'use client';

import { ArrowLeft, Download, Printer } from 'lucide-react';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { downloadFile, errorMessage, useApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { CoverageResult, GapResult, Report } from '@/lib/types';
import { REPORT_LABEL } from './report-types';
import {
  AccessibilityReport,
  AreaProfileReport,
  GapReport,
  InventoryReport,
  type AreaProfileResult,
  type InventoryResult,
} from './report-sections';

function ReportBody({ report }: { report: Report }) {
  const result: unknown = report.result;
  switch (report.reportType) {
    case 'area_profile':
      return <AreaProfileReport result={result as AreaProfileResult} />;
    case 'accessibility':
      return <AccessibilityReport result={result as CoverageResult} />;
    case 'gap_analysis':
      return <GapReport result={result as GapResult} />;
    case 'dataset_inventory':
      return <InventoryReport result={result as InventoryResult} />;
  }
}

export function ReportDetailView({ id }: { id: string }) {
  const { notify } = useToast();
  const { data, error, isLoading } = useApi<{ data: Report }>(`/reports/${id}`);
  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (isLoading || !data) return <LoadingBlock />;
  const r = data.data;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/reports" className="inline-flex items-center gap-1.5 py-1 pr-3 text-sm font-semibold text-stone-500 transition hover:text-brand-700">
          <ArrowLeft className="size-4" /> All reports
        </Link>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            icon={<Download className="size-4" />}
            onClick={() => downloadFile(`/reports/${r.id}/csv`, 'report.csv').catch((err) => notify(errorMessage(err), 'error'))}
          >
            Download CSV
          </Button>
          <Button icon={<Printer className="size-4" />} onClick={() => window.print()}>
            Print / save as PDF
          </Button>
        </div>
      </div>

      <article className="print-full mx-auto max-w-5xl rounded-3xl border border-stone-200/80 bg-surface px-8 py-8 shadow-soft sm:px-10">
        <header className="flex items-start justify-between gap-4 border-b-2 border-brand-700 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">{REPORT_LABEL[r.reportType]} report</p>
            <h1 className="mt-1 text-2xl font-semibold text-stone-900">{r.title}</h1>
            <p className="mt-1 text-sm text-stone-600">
              Generated {formatDate(r.createdAt)}
              {r.createdByName ? ` by ${r.createdByName}` : ''} · GeoBayan Spatial Decision Support System
            </p>
          </div>
          <BrandMark className="size-12" />
        </header>

        <ReportBody report={r} />

        <footer className="mt-8 border-t border-stone-200 pt-3 text-xs text-stone-500">
          Distances are straight-line (geodesic) from barangay representative points; road travel is longer. Planning thresholds are LGU-configurable
          defaults. Results reflect the data at the time of generation. Map data © OpenStreetMap contributors (ODbL); see dataset licenses for other
          sources.
        </footer>
      </article>
    </div>
  );
}
